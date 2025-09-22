const AWS = require('aws-sdk');
const { SSMClient, GetParameterCommand, GetParametersCommand } = require('@aws-sdk/client-ssm');
const Joi = require('joi');

class ConfigManager {
    constructor() {
        this.ssm = new SSMClient({});
        this.cachedConfig = null;
        this.cacheTimestamp = null;
        this.cacheTTL = 300000; // 5 minutes
    }

    /**
     * Configuration schema validation
     */
    getConfigSchema() {
        return Joi.object({
            email: Joi.object({
                fromEmail: Joi.string().email().required(),
                fromName: Joi.string().default('AWS Notification Service'),
                replyTo: Joi.string().email().optional(),
                region: Joi.string().default('us-east-1')
            }).required(),
            notification: Joi.object({
                defaultSubject: Joi.string().default('AWS Lambda Notification'),
                templatePrefix: Joi.string().default('/lambda-email-templates/'),
                enableHtml: Joi.boolean().default(true)
            }).required(),
            aws: Joi.object({
                region: Joi.string().default(process.env.SES_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1'),
                parameterStorePrefix: Joi.string().default('/lambda-email-service/')
            }).required()
        });
    }

    /**
     * Load configuration from multiple sources with priority:
     * 1. Environment variables
     * 2. AWS Parameter Store
     * 3. Default values
     */
    async loadConfig(useCache = true) {
        // Return cached config if valid
        if (useCache && this.cachedConfig && this.isCacheValid()) {
            return this.cachedConfig;
        }

        try {
            const config = {
                email: {},
                notification: {},
                aws: {}
            };

            // Load from environment variables first
            config.email.fromEmail = process.env.FROM_EMAIL;
            config.email.fromName = process.env.FROM_NAME;
            config.email.replyTo = process.env.REPLY_TO_EMAIL;
            config.email.region = process.env.SES_REGION;
            
            config.notification.defaultSubject = process.env.DEFAULT_SUBJECT;
            config.notification.templatePrefix = process.env.TEMPLATE_PREFIX;
            config.notification.enableHtml = process.env.ENABLE_HTML === 'true';

            config.aws.region = process.env.SES_REGION || process.env.AWS_DEFAULT_REGION;
            config.aws.parameterStorePrefix = process.env.PARAMETER_STORE_PREFIX;

            // Load from Parameter Store for missing values
            const parameterStoreConfig = await this.loadFromParameterStore(config.aws.parameterStorePrefix || '/lambda-email-service/');
            
            // Merge configurations (Parameter Store fills in gaps)
            this.mergeConfigs(config, parameterStoreConfig);

            // Validate final configuration
            const { error, value } = this.getConfigSchema().validate(config, { allowUnknown: false, stripUnknown: true });
            
            if (error) {
                throw new Error(`Configuration validation failed: ${error.details[0].message}`);
            }

            // Cache the validated configuration
            this.cachedConfig = value;
            this.cacheTimestamp = Date.now();

            return this.cachedConfig;

        } catch (error) {
            console.error('Failed to load configuration:', error);
            throw error;
        }
    }

    /**
     * Load configuration from AWS Parameter Store
     */
    async loadFromParameterStore(prefix) {
        try {
            const parameterNames = [
                `${prefix}email/fromEmail`,
                `${prefix}email/fromName`,
                `${prefix}email/replyTo`,
                `${prefix}email/region`,
                `${prefix}notification/defaultSubject`,
                `${prefix}notification/templatePrefix`,
                `${prefix}notification/enableHtml`,
                `${prefix}aws/region`
            ];

            const command = new GetParametersCommand({
                Names: parameterNames,
                WithDecryption: true
            });

            const response = await this.ssm.send(command);
            const config = {
                email: {},
                notification: {},
                aws: {}
            };

            if (response.Parameters) {
                response.Parameters.forEach(param => {
                    const key = param.Name.replace(prefix, '');
                    const [section, property] = key.split('/');
                    
                    if (config[section]) {
                        if (property === 'enableHtml') {
                            config[section][property] = param.Value === 'true';
                        } else {
                            config[section][property] = param.Value;
                        }
                    }
                });
            }

            return config;

        } catch (error) {
            console.warn('Failed to load from Parameter Store:', error.message);
            return { email: {}, notification: {}, aws: {} };
        }
    }

    /**
     * Merge two configuration objects, prioritizing non-empty values from the first config
     */
    mergeConfigs(primaryConfig, secondaryConfig) {
        Object.keys(secondaryConfig).forEach(section => {
            if (!primaryConfig[section]) {
                primaryConfig[section] = {};
            }

            Object.keys(secondaryConfig[section]).forEach(key => {
                if (!primaryConfig[section][key] && secondaryConfig[section][key]) {
                    primaryConfig[section][key] = secondaryConfig[section][key];
                }
            });
        });
    }

    /**
     * Check if cached configuration is still valid
     */
    isCacheValid() {
        return this.cacheTimestamp && (Date.now() - this.cacheTimestamp < this.cacheTTL);
    }

    /**
     * Get a specific configuration value with dot notation
     */
    async getConfig(path) {
        const config = await this.loadConfig();
        return this.getNestedValue(config, path);
    }

    /**
     * Get nested object value using dot notation
     */
    getNestedValue(obj, path) {
        return path.split('.').reduce((current, key) => current && current[key], obj);
    }

    /**
     * Invalidate cached configuration
     */
    invalidateCache() {
        this.cachedConfig = null;
        this.cacheTimestamp = null;
    }
}

module.exports = ConfigManager;