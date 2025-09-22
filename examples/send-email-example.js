const https = require('https');
const env = require('dotenv');
const path = require('path');

const envPath = path.join(__dirname, '../.env');

env.config({ path: envPath });

// Configuration - Replace with your actual values
const config = {
    apiEndpoint: process.env.EMAIL_API_ENDPOINT,
    apiKey: process.env.API_KEY,
    fromEmail: process.env.FROM_EMAIL,
    testEmail: process.env.TEST_EMAIL
};

/**
 * Send HTTP request to the email API
 */
function sendEmailRequest(data) {
    return new Promise((resolve, reject) => {
        const url = new URL(config.apiEndpoint);
        
        const postData = JSON.stringify(data);
        
        const options = {
            hostname: url.hostname,
            port: 443,
            path: url.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData),
                ...(config.apiKey && { 'X-API-Key': config.apiKey })
            }
        };

        const req = https.request(options, (res) => {
            let body = '';
            
            res.on('data', (chunk) => {
                body += chunk;
            });
            
            res.on('end', () => {
                try {
                    const response = JSON.parse(body);
                    resolve({
                        statusCode: res.statusCode,
                        headers: res.headers,
                        body: response
                    });
                } catch (error) {
                    reject(new Error(`Failed to parse response: ${error.message}`));
                }
            });
        });

        req.on('error', (error) => {
            reject(error);
        });

        req.write(postData);
        req.end();
    });
}

/**
 * Example 1: Send a simple text email
 */
async function sendSimpleTextEmail() {
    console.log('📧 Sending simple text email...');
    
    try {
        const emailData = {
            to: config.testEmail,
            subject: 'Hello from AWS Lambda',
            message: 'This is a test email sent from AWS Lambda using the email integration service!'
        };

        const response = await sendEmailRequest(emailData);
        console.log('Response:', response);
        if (response.statusCode === 200) {
            console.log('✅ Email sent successfully!');
            console.log('📨 Message ID:', response.body.messageId);
        } else {
            console.log('❌ Failed to send email:', response.body.error);
        }
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

/**
 * Example 2: Send an HTML email with multiple recipients
 */
async function sendHtmlEmail() {
    console.log('📧 Sending HTML email to multiple recipients...');
    
    try {
        const emailData = {
            to: [config.testEmail, 'another@example.com'],
            subject: 'HTML Newsletter - AWS Lambda Integration',
            message: 'This is the plain text version of our newsletter.',
            htmlMessage: `
                <html>
                    <head>
                        <style>
                            body { font-family: Arial, sans-serif; }
                            .header { background-color: #f0f0f0; padding: 20px; }
                            .content { padding: 20px; }
                            .footer { background-color: #333; color: white; padding: 10px; text-align: center; }
                        </style>
                    </head>
                    <body>
                        <div class="header">
                            <h1>🚀 AWS Lambda Email Service</h1>
                        </div>
                        <div class="content">
                            <h2>Welcome to our service!</h2>
                            <p>This is a <strong>beautifully formatted</strong> HTML email sent using our AWS Lambda integration.</p>
                            <ul>
                                <li>✅ Serverless architecture</li>
                                <li>✅ Automatic scaling</li>
                                <li>✅ Cost effective</li>
                                <li>✅ Highly reliable</li>
                            </ul>
                            <p><a href="https://aws.amazon.com/lambda/" style="color: #007dbc;">Learn more about AWS Lambda</a></p>
                        </div>
                        <div class="footer">
                            <p>Powered by AWS Lambda & Amazon SES</p>
                        </div>
                    </body>
                </html>
            `,
            cc: ['manager@example.com'],
            replyTo: 'support@yourdomain.com'
        };

        const response = await sendEmailRequest(emailData);
        
        if (response.statusCode === 200) {
            console.log('✅ HTML email sent successfully!');
            console.log('📨 Message ID:', response.body.messageId);
        } else {
            console.log('❌ Failed to send email:', response.body.error);
        }
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

/**
 * Example 3: Send a templated email (requires SES template)
 */
async function sendTemplatedEmail() {
    console.log('📧 Sending templated email...');
    
    try {
        const emailData = {
            to: config.testEmail,
            templateName: 'WelcomeTemplate', // This template must exist in SES
            templateData: {
                username: 'John Doe',
                activationUrl: 'https://example.com/activate/abc123',
                supportEmail: 'support@yourdomain.com'
            }
        };

        const response = await sendEmailRequest(emailData);
        
        if (response.statusCode === 200) {
            console.log('✅ Templated email sent successfully!');
            console.log('📨 Message ID:', response.body.messageId);
        } else {
            console.log('❌ Failed to send templated email:', response.body.error);
        }
    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

/**
 * Example 4: Send bulk emails with error handling
 */
async function sendBulkEmails() {
    console.log('📧 Sending bulk emails...');
    
    const recipients = [
        'user1@example.com',
        'user2@example.com',
        'user3@example.com',
        config.testEmail
    ];

    for (const recipient of recipients) {
        try {
            const emailData = {
                to: recipient,
                subject: 'Bulk Email Test',
                message: `Hello! This is a personalized email sent to ${recipient} using our AWS Lambda email service.`
            };

            const response = await sendEmailRequest(emailData);
            
            if (response.statusCode === 200) {
                console.log(`✅ Email sent to ${recipient} - ID: ${response.body.messageId}`);
            } else {
                console.log(`❌ Failed to send email to ${recipient}:`, response.body.error);
            }

            // Small delay to avoid rate limiting
            await new Promise(resolve => setTimeout(resolve, 1000));

        } catch (error) {
            console.error(`❌ Error sending to ${recipient}:`, error.message);
        }
    }
}

/**
 * Main function to run examples
 */
async function main() {
    console.log('🚀 AWS Lambda Email Service Examples');
    console.log('===================================\\n');

    // Validate configuration
    if (!config.apiEndpoint || config.apiEndpoint.includes('your-api-id')) {
        console.log('❌ Please update the config object with your actual API endpoint and API key');
        return;
    }

    try {
        // Run examples
        await sendSimpleTextEmail();
        console.log('\\n' + '─'.repeat(50) + '\\n');
        
        await sendHtmlEmail();
        console.log('\\n' + '─'.repeat(50) + '\\n');
        
        // Uncomment the following lines to test templated and bulk emails
        // await sendTemplatedEmail();
        // console.log('\\n' + '─'.repeat(50) + '\\n');
        
        // await sendBulkEmails();
        
    } catch (error) {
        console.error('❌ Main execution error:', error);
    }

    console.log('\\n🎉 Examples completed!');
}

// Run if this file is executed directly
if (require.main === module) {
    main();
}

module.exports = {
    sendEmailRequest,
    sendSimpleTextEmail,
    sendHtmlEmail,
    sendTemplatedEmail,
    sendBulkEmails
};