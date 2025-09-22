#!/usr/bin/env node

const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');
const env = require('dotenv');
const { execSync } = require('child_process');

class DeploymentManager {
    constructor() {
        // Log .env loading
        const envPath = path.join(__dirname, '../.env');
        console.log(`[deploy.js] Loading environment variables from: ${envPath}`);
        env.config({ path: envPath });

        // Log all loaded env vars relevant to AWS
        console.log(`[deploy.js] ENVIRONMENT: ${process.env.ENVIRONMENT}`);
        console.log(`[deploy.js] AWS_REGION: ${process.env.AWS_REGION}`);
        console.log(`[deploy.js] AWS_ACCESS_KEY_ID: ${process.env.AWS_ACCESS_KEY_ID ? '[set]' : '[not set]'}`);
        console.log(`[deploy.js] AWS_SECRET_ACCESS_KEY: ${process.env.AWS_SECRET_ACCESS_KEY ? '[set]' : '[not set]'}`);
        console.log(`[deploy.js] FROM_EMAIL: ${process.env.FROM_EMAIL}`);
        console.log(`[deploy.js] FROM_NAME: ${process.env.FROM_NAME}`);
        console.log(`[deploy.js] REPLY_TO_EMAIL: ${process.env.REPLY_TO_EMAIL}`);

        // Configuration
        this.config = {
            projectName: 'lambda-email-service',
            environment: process.env.ENVIRONMENT || 'dev',
            region: process.env.AWS_REGION || 'us-east-1',
            stackName: '',
            templatePath: path.join(__dirname, '../cloudformation/template.yaml'),
            buildPath: path.join(__dirname, '../lambda-deployment.zip')
        };

        this.config.stackName = `${this.config.projectName}-${this.config.environment}`;

        // Warn if region is missing
        if (!this.config.region) {
            console.warn('[deploy.js] WARNING: AWS region is missing! Set AWS_REGION in your .env or environment.');
        }

        // Set AWS region
        AWS.config.update({ region: this.config.region });

        // Log AWS SDK config
        console.log(`[deploy.js] AWS SDK config:`, AWS.config);

        this.cloudformation = new AWS.CloudFormation({ region: this.config.region });
        this.lambda = new AWS.Lambda({ region: this.config.region });
        this.s3 = new AWS.S3({ region: this.config.region });

        if (process.env.CLOUDFORMATION_ROLE_ARN) {
            console.log(`[deploy.js] Using CloudFormation service role: ${process.env.CLOUDFORMATION_ROLE_ARN}`);
        } else {
            console.log('[deploy.js] No CloudFormation service role specified; using caller credentials to create resources');
        }
    }

    /**
     * Main deployment function
     */
    async deploy() {
        try {
            console.log('🚀 Starting deployment process...');
            console.log(`[deploy.js] Full config:`, this.config);
            console.log(`Project: ${this.config.projectName}`);
            console.log(`Environment: ${this.config.environment}`);
            console.log(`Region: ${this.config.region}`);
            console.log(`Stack: ${this.config.stackName}\n`);

            // Validate required parameters
            await this.validateRequiredParameters();

            // Log before building Lambda package
            console.log('[deploy.js] Building Lambda package...');
            await this.buildLambdaPackage();

            // Log before stack operation
            console.log('[deploy.js] Checking if CloudFormation stack exists...');
            const stackExists = await this.checkStackExists();

            if (stackExists) {
                console.log('📦 Updating existing CloudFormation stack...');
                await this.updateStack();
            } else {
                console.log('🆕 Creating new CloudFormation stack...');
                await this.createStack();
            }

            // Log after stack operation
            console.log('[deploy.js] CloudFormation deployment completed successfully.');
            
            // Note: Lambda code update through CloudFormation requires a stack update with new code
            console.log('📝 Note: To update Lambda function code, use CloudFormation stack update with the deployment package.');

            // Log before getting stack outputs
            console.log('[deploy.js] Fetching stack outputs...');
            const outputs = await this.getStackOutputs();
            this.displayDeploymentInfo(outputs);

            console.log('\n✅ Deployment completed successfully!');

        } catch (error) {
            console.error('\n❌ Deployment failed:', error);
            process.exit(1);
        }
    }

    /**
     * Validate required deployment parameters
     */
    async validateRequiredParameters() {
        console.log('[deploy.js] Validating required environment variables...');
        const requiredEnvVars = ['FROM_EMAIL', 'AWS_REGION'];
        const missing = requiredEnvVars.filter(env => !process.env[env]);

        if (missing.length > 0) {
            console.error(`[deploy.js] ERROR: Missing required environment variables: ${missing.join(', ')}`);
            throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
        }

        // Validate template exists
        if (!fs.existsSync(this.config.templatePath)) {
            console.error(`[deploy.js] ERROR: CloudFormation template not found: ${this.config.templatePath}`);
            throw new Error(`CloudFormation template not found: ${this.config.templatePath}`);
        }

        console.log('[deploy.js] ✅ Required parameters validated');
    }

    /**
     * Build Lambda deployment package
     */
    async buildLambdaPackage() {
        console.log('📦 Building Lambda deployment package...');
        
        try {
            // Clean previous build
            if (fs.existsSync(this.config.buildPath)) {
                fs.unlinkSync(this.config.buildPath);
            }

            // Create zip package
            const buildDir = path.dirname(this.config.buildPath);
            process.chdir(buildDir);
            
            execSync('npm run build', { stdio: 'inherit' });
            
            console.log(`✅ Lambda package built: ${this.config.buildPath}`);
        } catch (error) {
            throw new Error(`Failed to build Lambda package: ${error.message}`);
        }
    }

    /**
     * Upload Lambda package to S3 for CloudFormation deployment
     */
    async uploadLambdaPackageToS3() {
        try {
            const bucketName = `${this.config.projectName}-${this.config.environment}-lambda-deployments-${await this.getAccountId()}`;
            const key = 'lambda-deployment.zip';
            
            // Read the zip file
            const zipFile = fs.readFileSync(this.config.buildPath);
            
            // Check if bucket exists, if not, CloudFormation will create it
            const params = {
                Bucket: bucketName,
                Key: key,
                Body: zipFile,
                ContentType: 'application/zip'
            };
            
            console.log(`📤 Uploading to s3://${bucketName}/${key}`);
            await this.s3.upload(params).promise();
            console.log('✅ Lambda package uploaded to S3');
        } catch (error) {
            // If bucket doesn't exist, that's OK - CloudFormation will create it
            if (error.code === 'NoSuchBucket') {
                console.log('📦 S3 bucket will be created by CloudFormation');
                return;
            }
            throw new Error(`Failed to upload Lambda package to S3: ${error.message}`);
        }
    }

    /**
     * Get AWS Account ID
     */
    async getAccountId() {
        if (!this.accountId) {
            const sts = new AWS.STS({ region: this.config.region });
            const result = await sts.getCallerIdentity().promise();
            this.accountId = result.Account;
        }
        return this.accountId;
    }

    /**
     * Check if CloudFormation stack exists
     */
    async checkStackExists() {
        try {
            await this.cloudformation.describeStacks({ 
                StackName: this.config.stackName 
            }).promise();
            return true;
        } catch (error) {
            if (error.code === 'ValidationError' && error.message.includes('does not exist')) {
                return false;
            }
            console.error('Error checking stack existence:', error);
            throw error;
        }
    }

    /**
     * Create new CloudFormation stack
     */
    async createStack() {
        const templateBody = fs.readFileSync(this.config.templatePath, 'utf8');
        
        const params = {
            StackName: this.config.stackName,
            TemplateBody: templateBody,
            Parameters: this.getCloudFormationParameters(),
            Capabilities: ['CAPABILITY_NAMED_IAM'],
            Tags: [
                { Key: 'Project', Value: this.config.projectName },
                { Key: 'Environment', Value: this.config.environment },
                { Key: 'ManagedBy', Value: 'DeploymentScript' }
            ]
        };

        if (process.env.CLOUDFORMATION_ROLE_ARN) {
            params.RoleARN = process.env.CLOUDFORMATION_ROLE_ARN;
        }

        const result = await this.cloudformation.createStack(params).promise();
        await this.waitForStackOperation(result.StackId, 'CREATE_COMPLETE');
        
        console.log('✅ Stack created successfully');
    }

    /**
     * Update existing CloudFormation stack
     */
    async updateStack() {
        const templateBody = fs.readFileSync(this.config.templatePath, 'utf8');
        
        try {
            const params = {
                StackName: this.config.stackName,
                TemplateBody: templateBody,
                Parameters: this.getCloudFormationParameters(),
                Capabilities: ['CAPABILITY_NAMED_IAM']
            };

            if (process.env.CLOUDFORMATION_ROLE_ARN) {
                params.RoleARN = process.env.CLOUDFORMATION_ROLE_ARN;
            }

            const result = await this.cloudformation.updateStack(params).promise();
            await this.waitForStackOperation(result.StackId, 'UPDATE_COMPLETE');
            
            console.log('✅ Stack updated successfully');
        } catch (error) {
            if (error.message.includes('No updates are to be performed')) {
                console.log('ℹ️  No stack updates required');
            } else {
                throw error;
            }
        }
    }

    /**
     * Get CloudFormation parameters from environment variables
     */
    getCloudFormationParameters() {
        const parameters = [
            { ParameterKey: 'ProjectName', ParameterValue: this.config.projectName },
            { ParameterKey: 'Environment', ParameterValue: this.config.environment },
            { ParameterKey: 'FromEmail', ParameterValue: process.env.FROM_EMAIL }
        ];

        // Optional parameters
        if (process.env.FROM_NAME) {
            parameters.push({ ParameterKey: 'FromName', ParameterValue: process.env.FROM_NAME });
        }
        
        if (process.env.REPLY_TO_EMAIL) {
            parameters.push({ ParameterKey: 'ReplyToEmail', ParameterValue: process.env.REPLY_TO_EMAIL });
        }

        if (process.env.ENABLE_API_KEY) {
            parameters.push({ ParameterKey: 'EnableApiKey', ParameterValue: process.env.ENABLE_API_KEY });
        }

        if (process.env.LAMBDA_TIMEOUT) {
            parameters.push({ ParameterKey: 'LambdaTimeout', ParameterValue: process.env.LAMBDA_TIMEOUT });
        }

        if (process.env.LAMBDA_MEMORY_SIZE) {
            parameters.push({ ParameterKey: 'LambdaMemorySize', ParameterValue: process.env.LAMBDA_MEMORY_SIZE });
        }

        return parameters;
    }

    /**
     * Wait for CloudFormation stack operation to complete
     */
    async waitForStackOperation(stackId, targetStatus) {
        console.log(`⏳ Waiting for stack operation to complete...`);
        
        const params = { StackName: stackId };
        
        while (true) {
            const result = await this.cloudformation.describeStacks(params).promise();
            const stack = result.Stacks[0];
            
            console.log(`   Status: ${stack.StackStatus}`);
            
            if (stack.StackStatus === targetStatus) {
                break;
            }
            
            if (stack.StackStatus.includes('FAILED') || stack.StackStatus.includes('ROLLBACK')) {
                // Get stack events to show failure details
                await this.showStackFailureEvents(stackId);
                throw new Error(`Stack operation failed: ${stack.StackStatus} - ${stack.StackStatusReason}`);
            }
            
            // Wait 10 seconds before checking again
            await new Promise(resolve => setTimeout(resolve, 10000));
        }
    }

    /**
     * Show stack failure events for debugging
     */
    async showStackFailureEvents(stackId) {
        try {
            console.log('\n📋 Stack failure events:');
            const events = await this.cloudformation.describeStackEvents({ StackName: stackId }).promise();
            
            // Find failed events
            const failedEvents = events.StackEvents.filter(event => 
                event.ResourceStatus && (
                    event.ResourceStatus.includes('FAILED') || 
                    event.ResourceStatus.includes('ROLLBACK')
                )
            ).slice(0, 10); // Show last 10 failure events
            
            if (failedEvents.length === 0) {
                console.log('   No specific failure events found');
                return;
            }
            
            failedEvents.forEach(event => {
                console.log(`   ❌ ${event.LogicalResourceId}: ${event.ResourceStatus}`);
                if (event.ResourceStatusReason) {
                    console.log(`      Reason: ${event.ResourceStatusReason}`);
                }
            });
            console.log('');
        } catch (error) {
            console.log('   Could not retrieve stack events:', error.message);
        }
    }

    /**
     * Update Lambda function code
     */
    async updateLambdaCode() {
        console.log('🔄 Updating Lambda function code...');
        
        try {
            // Get function name from stack outputs
            const outputs = await this.getStackOutputs();
            const functionName = outputs.LambdaFunctionName;
            
            if (!functionName) {
                throw new Error('Lambda function name not found in stack outputs');
            }

            // Read zip file
            const zipBuffer = fs.readFileSync(this.config.buildPath);
            
            // Update function code
            const params = {
                FunctionName: functionName,
                ZipFile: zipBuffer
            };
            
            await this.lambda.updateFunctionCode(params).promise();
            
            console.log('✅ Lambda function code updated');
        } catch (error) {
            throw new Error(`Failed to update Lambda code: ${error.message}`);
        }
    }

    /**
     * Get CloudFormation stack outputs
     */
    async getStackOutputs() {
        const result = await this.cloudformation.describeStacks({ 
            StackName: this.config.stackName 
        }).promise();
        
        const stack = result.Stacks[0];
        const outputs = {};
        
        if (stack.Outputs) {
            stack.Outputs.forEach(output => {
                outputs[output.OutputKey] = output.OutputValue;
            });
        }
        
        return outputs;
    }

    /**
     * Display deployment information
     */
    displayDeploymentInfo(outputs) {
        console.log('\n🎉 Deployment Information:');
        console.log('════════════════════════════');
        
        if (outputs.ApiEndpoint) {
            console.log(`📡 API Endpoint: ${outputs.ApiEndpoint}`);
        }
        
        if (outputs.ApiKey) {
            console.log(`🔑 API Key: ${outputs.ApiKey}`);
        }
        
        if (outputs.LambdaFunctionName) {
            console.log(`⚡ Lambda Function: ${outputs.LambdaFunctionName}`);
        }
        
        if (outputs.S3DeploymentBucket) {
            console.log(`🪣 S3 Deployment Bucket: ${outputs.S3DeploymentBucket}`);
        }
        
        console.log('\n📋 Next Steps:');
        console.log('1. Verify your email address in AWS SES console');
        console.log('2. Test the API endpoint with a sample request');
        console.log('3. Configure your applications to use the API');
    }
}

// Command line interface
if (require.main === module) {
    const manager = new DeploymentManager();
    manager.deploy().catch(error => {
        console.error('Deployment failed:', error);
        process.exit(1);
    });
}

module.exports = DeploymentManager;