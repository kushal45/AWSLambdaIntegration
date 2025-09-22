const { SESClient, SendEmailCommand, SendTemplatedEmailCommand } = require('@aws-sdk/client-ses');
const ConfigManager = require('../config/configManager');

class EmailNotificationHandler {
    constructor() {
        this.configManager = new ConfigManager();
        this.ses = null;
    }

    /**
     * Initialize SES client with configuration
     */
    async initializeSES() {
        if (!this.ses) {
            const config = await this.configManager.loadConfig();
            this.ses = new SESClient({
                region: config.email.region
            });
        }
        return this.ses;
    }

    /**
     * Main Lambda handler function
     */
    async handler(event, context) {
        console.log('Received event:', JSON.stringify(event, null, 2));
        
        try {
            // Initialize SES client
            await this.initializeSES();
            
            // Parse the incoming request
            const requestBody = this.parseRequest(event);
            
            // Validate required fields
            this.validateRequest(requestBody);
            
            // Send email based on type (simple or templated)
            let result;
            if (requestBody.templateName) {
                result = await this.sendTemplatedEmail(requestBody);
            } else {
                result = await this.sendSimpleEmail(requestBody);
            }
            
            // Return success response
            return this.createResponse(200, {
                success: true,
                messageId: result.MessageId,
                message: 'Email sent successfully'
            });

        } catch (error) {
            console.error('Error processing email request:', error);
            
            return this.createResponse(500, {
                success: false,
                error: error.message,
                message: 'Failed to send email'
            });
        }
    }

    /**
     * Parse incoming request from API Gateway
     */
    parseRequest(event) {
        let body;
        
        // Handle different event sources
        if (event.body) {
            // API Gateway event
            body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
        } else if (event.Records && event.Records[0]) {
            // SNS or SQS event
            const record = event.Records[0];
            if (record.Sns) {
                body = JSON.parse(record.Sns.Message);
            } else if (record.body) {
                body = typeof record.body === 'string' ? JSON.parse(record.body) : record.body;
            }
        } else {
            // Direct invocation
            body = event;
        }

        return body || {};
    }

    /**
     * Validate email request
     */
    validateRequest(requestBody) {
        if (!requestBody.to) {
            throw new Error('Missing required field: to');
        }

        if (!requestBody.subject && !requestBody.templateName) {
            throw new Error('Either subject or templateName is required');
        }

        if (!requestBody.message && !requestBody.templateData && !requestBody.templateName) {
            throw new Error('Either message, templateData, or templateName is required');
        }

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const recipients = Array.isArray(requestBody.to) ? requestBody.to : [requestBody.to];
        
        recipients.forEach(email => {
            if (!emailRegex.test(email)) {
                throw new Error(`Invalid email format: ${email}`);
            }
        });
    }

    /**
     * Send simple email
     */
    async sendSimpleEmail(requestBody) {
        const config = await this.configManager.loadConfig();
        
        const recipients = Array.isArray(requestBody.to) ? requestBody.to : [requestBody.to];
        
        const params = {
            Source: requestBody.from || `${config.email.fromName} <${config.email.fromEmail}>`,
            Destination: {
                ToAddresses: recipients,
                CcAddresses: requestBody.cc || [],
                BccAddresses: requestBody.bcc || []
            },
            Message: {
                Subject: {
                    Data: requestBody.subject || config.notification.defaultSubject,
                    Charset: 'UTF-8'
                },
                Body: {}
            },
            ReplyToAddresses: requestBody.replyTo ? [requestBody.replyTo] : (config.email.replyTo ? [config.email.replyTo] : [])
        };

        // Set message body (HTML and/or Text)
        if (requestBody.htmlMessage || (config.notification.enableHtml && requestBody.message)) {
            params.Message.Body.Html = {
                Data: requestBody.htmlMessage || this.convertToHtml(requestBody.message),
                Charset: 'UTF-8'
            };
        }

        if (requestBody.message) {
            params.Message.Body.Text = {
                Data: requestBody.message,
                Charset: 'UTF-8'
            };
        }

        console.log('Sending simple email with params:', JSON.stringify(params, null, 2));
        
        const command = new SendEmailCommand(params);
        return await this.ses.send(command);
    }

    /**
     * Send templated email using SES templates
     */
    async sendTemplatedEmail(requestBody) {
        const config = await this.configManager.loadConfig();
        
        const recipients = Array.isArray(requestBody.to) ? requestBody.to : [requestBody.to];
        
        const params = {
            Source: requestBody.from || `${config.email.fromName} <${config.email.fromEmail}>`,
            Destination: {
                ToAddresses: recipients,
                CcAddresses: requestBody.cc || [],
                BccAddresses: requestBody.bcc || []
            },
            Template: requestBody.templateName,
            TemplateData: JSON.stringify(requestBody.templateData || {}),
            ReplyToAddresses: requestBody.replyTo ? [requestBody.replyTo] : (config.email.replyTo ? [config.email.replyTo] : [])
        };

        console.log('Sending templated email with params:', JSON.stringify(params, null, 2));
        
        const command = new SendTemplatedEmailCommand(params);
        return await this.ses.send(command);
    }

    /**
     * Convert plain text to basic HTML
     */
    convertToHtml(text) {
        return text
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0)
            .map(line => `<p>${line}</p>`)
            .join('\n');
    }

    /**
     * Create API Gateway response
     */
    createResponse(statusCode, body) {
        return {
            statusCode: statusCode,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
                'Access-Control-Allow-Methods': 'POST,OPTIONS'
            },
            body: JSON.stringify(body)
        };
    }
}

// Create handler instance
const emailHandler = new EmailNotificationHandler();

// Export the handler function
exports.handler = async (event, context) => {
    return await emailHandler.handler(event, context);
};

// Export the class for testing
exports.EmailNotificationHandler = EmailNotificationHandler;