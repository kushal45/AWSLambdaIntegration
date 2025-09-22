#!/usr/bin/env node

const readline = require('readline');
const fs = require('fs');
const path = require('path');
const AWS = require('aws-sdk');
const env = require('dotenv');

// Simple CLI args parser (no external deps)
function parseArgs(argv) {
    const args = {};
    const arr = argv.slice(2);
    for (let i = 0; i < arr.length; i++) {
        const token = arr[i];
        if (!token.startsWith('--')) continue;
        const key = token.replace(/^--/, '');
        const next = arr[i + 1];
        if (!next || next.startsWith('--')) {
            args[key] = true; // boolean flag
        } else {
            args[key] = next;
            i++;
        }
    }
    return args;
}

class ConfigurationManager {
    constructor() {
        this.args = parseArgs(process.argv);
        this.envFilePath = path.join(__dirname, '../.env');
        this.rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });
        env.config({ path: this.envFilePath });
        this.nonInteractive = !!(this.args['no-prompt'] || this.args['non-interactive'] || this.args['ci']);
        this.validateOnly = !!(this.args['validate-only'] || this.args['check']);
        this.skipAwsValidate = !!this.args['skip-aws-validate'];
    }

    /**
     * Main configuration function
     */
    async configure() {
        try {
            console.log('🔧 AWS Lambda Email Service Configuration');
            console.log('═══════════════════════════════════════\n');
            if (this.nonInteractive) {
                console.log('Running in non-interactive mode (using .env and CLI overrides).');
            }
            if (this.validateOnly) {
                console.log('Validate-only mode: will validate configuration but not write .env');
            }

            // Collect configuration
            const config = await this.collectConfiguration();

            // Validate required for deploy
            this.validateRequiredForDeploy(config);

            // Validate AWS credentials
            if (!this.skipAwsValidate) {
                await this.validateAwsCredentials(config);
                // Validate SES setup
                await this.validateSESSetup(config);
            } else {
                console.log('\n⏭️  Skipping AWS and SES validation by flag --skip-aws-validate');
            }

            // Save configuration to .env file
            if (!this.validateOnly) {
                this.saveConfiguration(config);
            } else {
                console.log('\nℹ️  Skipped saving .env (validate-only mode)');
            }

            console.log('\n✅ Configuration completed successfully!');
            console.log('\nNext steps:');
            console.log('1. Run "npm run deploy" to deploy the service');
            console.log('2. Verify your email address in AWS SES console');
            console.log('3. Test the API endpoint\n');

        } catch (error) {
            console.error('\n❌ Configuration failed:', error.message);
            process.exit(1);
        } finally {
            this.rl.close();
        }
    }

    /**
     * Collect configuration from user input
     */
    async collectConfiguration() {
        const args = this.args;
        const isInteractive = !this.nonInteractive;
        const config = {};

        // Seed from .env
        const envDefaults = {
            awsRegion: process.env.AWS_REGION || 'us-east-1',
            awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
            awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
            environment: process.env.ENVIRONMENT || 'dev',
            projectName: process.env.PROJECT_NAME || 'lambda-email-service',
            fromEmail: process.env.FROM_EMAIL || '',
            fromName: process.env.FROM_NAME || 'AWS Notification Service',
            replyToEmail: process.env.REPLY_TO_EMAIL || '',
            enableApiKey: (process.env.ENABLE_API_KEY ?? 'true') === 'true',
            lambdaTimeout: process.env.LAMBDA_TIMEOUT || '30',
            lambdaMemorySize: process.env.LAMBDA_MEMORY_SIZE || '256'
        };

        // CLI overrides (kebab-case)
        const cliOverrides = {
            awsRegion: args.region,
            awsAccessKeyId: args['access-key-id'],
            awsSecretAccessKey: args['secret-access-key'],
            environment: args.environment,
            projectName: args['project-name'],
            fromEmail: args['from-email'],
            fromName: args['from-name'],
            replyToEmail: args['reply-to-email'],
            enableApiKey: typeof args['enable-api-key'] !== 'undefined' ? String(args['enable-api-key']).toLowerCase() !== 'false' : undefined,
            lambdaTimeout: args['lambda-timeout'],
            lambdaMemorySize: args['lambda-memory-size']
        };

        // Merge: CLI > .env defaults
        Object.assign(config, envDefaults);
        Object.keys(cliOverrides).forEach(k => {
            if (typeof cliOverrides[k] !== 'undefined' && cliOverrides[k] !== '') {
                config[k] = cliOverrides[k];
            }
        });

        // Interactive prompts ONLY for missing essentials
        console.log('📡 AWS Configuration');
        console.log('───────────────────');

        if (isInteractive) {
            config.awsRegion = await this.askQuestion(
                `AWS Region [${config.awsRegion}]: `,
                config.awsRegion
            );

            if (!config.awsAccessKeyId && !process.env.AWS_PROFILE) {
                config.awsAccessKeyId = await this.askQuestion(
                    'AWS Access Key ID (leave empty to use default credentials/profile): ',
                    ''
                );
            }
            if (config.awsAccessKeyId && !config.awsSecretAccessKey) {
                config.awsSecretAccessKey = await this.askQuestion(
                    'AWS Secret Access Key: ',
                    '',
                    true
                );
            }
        }

        // Project Configuration
        console.log('\n🚀 Project Configuration');
        console.log('────────────────────────');
        if (isInteractive) {
            config.environment = await this.askQuestion(
                `Environment (dev/staging/prod) [${config.environment}]: `,
                config.environment,
                true
            );
            console.log(`Using environment: ${config.environment}`);
            config.projectName = await this.askQuestion(
                `Project Name [${config.projectName}]: `,
                config.projectName
            );
        }

        // Email Configuration
        console.log('\n📧 Email Configuration');
        console.log('─────────────────────');
        if (isInteractive && !config.fromEmail) {
            config.fromEmail = await this.askQuestion(
                'From Email Address (must be verified in SES): ',
                ''
            );
        }
        if (isInteractive) {
            config.fromName = await this.askQuestion(
                `From Name [${config.fromName}]: `,
                config.fromName
            );
            config.replyToEmail = await this.askQuestion(
                `Reply-To Email (optional) [${config.replyToEmail}]: `,
                config.replyToEmail
            );
        }

        // API Configuration
        console.log('\n🔑 API Configuration');
        console.log('───────────────────');
        if (isInteractive && typeof cliOverrides.enableApiKey === 'undefined' && process.env.ENABLE_API_KEY == null) {
            const enableApiKey = await this.askQuestion(
                `Enable API Key authentication (y/n) [${config.enableApiKey ? 'y' : 'n'}]: `,
                config.enableApiKey ? 'y' : 'n'
            );
            config.enableApiKey = enableApiKey.toLowerCase() === 'y' || enableApiKey.toLowerCase() === 'yes';
        }

        // Lambda Configuration
        console.log('\n⚡ Lambda Configuration');
        console.log('──────────────────────');
        if (isInteractive) {
            config.lambdaTimeout = await this.askQuestion(
                `Lambda Timeout (seconds) [${config.lambdaTimeout}]: `,
                String(config.lambdaTimeout)
            );
            config.lambdaMemorySize = await this.askQuestion(
                `Lambda Memory Size (MB) [${config.lambdaMemorySize}]: `,
                String(config.lambdaMemorySize)
            );
        }

        return config;
    }

    /**
     * Validate configuration required for deploy.js to run
     */
    validateRequiredForDeploy(config) {
        const errors = [];

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const envAllowed = ['dev', 'staging', 'prod'];
        const memAllowed = [128, 256, 512, 1024, 2048, 3008];

        if (!config.awsRegion) errors.push('AWS_REGION is required');
        if (!config.fromEmail) errors.push('FROM_EMAIL is required');
        if (config.fromEmail && !emailRegex.test(config.fromEmail)) errors.push('FROM_EMAIL must be a valid email');
        if (config.replyToEmail && !emailRegex.test(config.replyToEmail)) errors.push('REPLY_TO_EMAIL must be a valid email');

        const envVal = String(config.environment || '').toLowerCase();
        if (!envVal || !envAllowed.includes(envVal)) {
            errors.push(`ENVIRONMENT must be one of: ${envAllowed.join(', ')}`);
        }

        const timeout = Number(config.lambdaTimeout);
        if (!Number.isInteger(timeout) || timeout < 1 || timeout > 900) {
            errors.push('LAMBDA_TIMEOUT must be an integer between 1 and 900');
        }

        const memory = Number(config.lambdaMemorySize);
        if (!memAllowed.includes(memory)) {
            errors.push(`LAMBDA_MEMORY_SIZE must be one of: ${memAllowed.join(', ')}`);
        }

        if (typeof config.enableApiKey !== 'boolean') {
            errors.push('ENABLE_API_KEY must be a boolean');
        }

        if (config.awsAccessKeyId && !config.awsSecretAccessKey) {
            errors.push('AWS_SECRET_ACCESS_KEY is required when AWS_ACCESS_KEY_ID is provided');
        }

        // Validate that CloudFormation template exists (deploy.js relies on it)
        const templatePath = path.join(__dirname, '../cloudformation/template.yaml');
        if (!fs.existsSync(templatePath)) {
            errors.push(`CloudFormation template not found at ${templatePath}`);
        }

        if (errors.length) {
            throw new Error('Configuration validation failed:\n - ' + errors.join('\n - '));
        }

        // Normalize some values back to strings expected in .env
        config.environment = envVal;
        config.lambdaTimeout = String(timeout);
        config.lambdaMemorySize = String(memory);
        return true;
    }

    /**
     * Ask a question and return the answer
     */
    async askQuestion(question, defaultValue = '', isPassword = false) {
        return new Promise((resolve) => {
            if (isPassword) {
                // Hide input for passwords
                process.stdout.write(question);
                process.stdin.setRawMode(true);
                process.stdin.resume();
                process.stdin.setEncoding('utf8');
                
                let input = '';
                process.stdin.on('data', (char) => {
                    char = char + '';
                    
                    switch (char) {
                        case '\n':
                        case '\r':
                        case '\u0004':
                            process.stdin.setRawMode(false);
                            process.stdin.pause();
                            process.stdout.write('\n');
                            process.stdin.removeAllListeners('data');
                            resolve(input || defaultValue);
                            break;
                        case '\u0003':
                            process.exit();
                            break;
                        default:
                            input += char;
                            break;
                    }
                });
            } else {
                //console.log("question:   " + question + (defaultValue? ` (default: ${defaultValue})` : ''));
                this.rl.question(question, (answer) => {
                    resolve(answer || defaultValue);
                });
            }
        });
    }

    /**
     * Validate AWS credentials
     */
    async validateAwsCredentials(config) {
        console.log('\n🔐 Validating AWS credentials...');
        
        try {
            // Configure AWS SDK
            AWS.config.update({
                region: config.awsRegion,
                ...(config.awsAccessKeyId && {
                    accessKeyId: config.awsAccessKeyId,
                    secretAccessKey: config.awsSecretAccessKey
                })
            });

            // Test AWS credentials
            const sts = new AWS.STS();
            const identity = await sts.getCallerIdentity().promise();
            
            console.log(`✅ AWS credentials validated for account: ${identity.Account}`);
            console.log(`   User: ${identity.Arn}`);

        } catch (error) {
            throw new Error(`AWS credential validation failed: ${error.message}`);
        }
    }

    /**
     * Validate SES setup
     */
    async validateSESSetup(config) {
        console.log('\n📬 Validating SES setup...');
        
        try {
            const ses = new AWS.SES({ region: config.awsRegion });
            
            // Check if email is verified
            const verifiedEmails = await ses.listVerifiedEmailAddresses().promise();
            const isEmailVerified = verifiedEmails.VerifiedEmailAddresses.includes(config.fromEmail);
            
            if (!isEmailVerified) {
                console.log('⚠️  Email address is not verified in SES');
                console.log(`   Please verify ${config.fromEmail} in the AWS SES console`);
                
                let shouldContinue = 'y';
                if (!this.nonInteractive) {
                    shouldContinue = await this.askQuestion(
                        'Continue anyway? (y/n) [y]: ',
                        'y'
                    );
                }
                
                if (shouldContinue.toLowerCase() !== 'y' && shouldContinue.toLowerCase() !== 'yes' && shouldContinue !== '') {
                    throw new Error('Email verification required');
                }
            } else {
                console.log(`✅ Email address ${config.fromEmail} is verified in SES`);
            }

            // Check SES sending quota
            const quota = await ses.getSendQuota().promise();
            console.log(`📊 SES Sending Quota: ${quota.SentLast24Hours}/${quota.Max24HourSend} emails sent today`);

        } catch (error) {
            console.log(`⚠️  SES validation warning: ${error.message}`);
            console.log('   This is not critical - you can verify your email later');
        }
    }

    /**
     * Save configuration to .env file
     */
    saveConfiguration(config) {
        console.log('\n💾 Saving configuration...');
        
        const envContent = [
            '# AWS Configuration',
            `AWS_REGION=${config.awsRegion}`,
            ...(config.awsAccessKeyId ? [`AWS_ACCESS_KEY_ID=${config.awsAccessKeyId}`] : []),
            ...(config.awsSecretAccessKey ? [`AWS_SECRET_ACCESS_KEY=${config.awsSecretAccessKey}`] : []),
            '',
            '# Project Configuration',
            `ENVIRONMENT=${config.environment}`,
            `PROJECT_NAME=${config.projectName}`,
            '',
            '# Email Configuration',
            `FROM_EMAIL=${config.fromEmail}`,
            `FROM_NAME=${config.fromName}`,
            ...(config.replyToEmail ? [`REPLY_TO_EMAIL=${config.replyToEmail}`] : []),
            `SES_REGION=${config.awsRegion}`,
            '',
            '# API Configuration',
            `ENABLE_API_KEY=${config.enableApiKey}`,
            '',
            '# Lambda Configuration',
            `LAMBDA_TIMEOUT=${config.lambdaTimeout}`,
            `LAMBDA_MEMORY_SIZE=${config.lambdaMemorySize}`,
            '',
            '# Parameter Store Configuration',
            `PARAMETER_STORE_PREFIX=/${config.projectName}-${config.environment}/`,
            ''
        ].join('\n');

        fs.writeFileSync(this.envFilePath, envContent);
        console.log(`✅ Configuration saved to ${this.envFilePath}`);
    }

    /**
     * Load existing configuration from .env file
     */
    loadExistingConfiguration() {
        if (fs.existsSync(this.envFilePath)) {
            const envContent = fs.readFileSync(this.envFilePath, 'utf8');
            const envLines = envContent.split('\n');
            
            envLines.forEach(line => {
                const [key, value] = line.split('=');
                if (key && value && !process.env[key]) {
                    process.env[key] = value;
                }
            });
        }
    }
}

// Command line interface
if (require.main === module) {
    const manager = new ConfigurationManager();
    
    // Load existing configuration
    manager.loadExistingConfiguration();
    
    // Start configuration
    manager.configure().catch(error => {
        console.error('Configuration failed:', error);
        process.exit(1);
    });
}

module.exports = ConfigurationManager;