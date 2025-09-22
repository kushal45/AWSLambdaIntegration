# AWS Lambda Email Integration Service

A comprehensive AWS Lambda integration service with API Gateway for sending email notifications via Amazon SES. This service provides a scalable, serverless solution for email notifications with dynamic configuration management and easy deployment.

## 🚀 Features

- **Serverless Architecture**: Built on AWS Lambda for automatic scaling and cost efficiency
- **API Gateway Integration**: RESTful API for sending emails with CORS support
- **Dynamic Configuration**: Supports environment variables and AWS Parameter Store
- **Multiple Email Formats**: Support for plain text, HTML, and templated emails
- **Flexible Authentication**: Optional API key authentication
- **Comprehensive Logging**: CloudWatch integration for monitoring and debugging
- **Easy Deployment**: Automated CloudFormation deployment with scripts
- **Production Ready**: IAM roles, security best practices, and error handling

## 📋 Prerequisites

Before getting started, ensure you have:

- AWS CLI installed and configured
- Node.js (version 14 or higher)
- npm or yarn package manager
- An AWS account with appropriate permissions
- A verified email address in Amazon SES

## 🛠️ Quick Start

### 1. Clone and Install

```bash
git clone <repository-url>
cd awsLamdbaIntegration
npm install
```

### 2. Configure the Service

Run the interactive configuration script:

```bash
npm run configure
```

This will guide you through setting up:
- AWS credentials and region
- Email configuration (from address, display name)
- API settings (authentication, limits)
- Lambda configuration (timeout, memory)

Advanced usage:

- The configurator primarily reads from your `.env` file and only prompts for missing values. You can also pass CLI flags to override values without prompts.
- Non-interactive/CI mode (no prompts):

```bash
node scripts/configure.js --no-prompt
```

- Validate-only (don’t write `.env`, just pre-validate everything needed by deploy):

```bash
node scripts/configure.js --validate-only --no-prompt
```

- Useful flags:
  - `--region us-east-1`
  - `--environment dev|staging|prod`
  - `--project-name lambda-email-service`
  - `--from-email you@domain.com`
  - `--from-name "Your Service"`
  - `--reply-to-email help@domain.com`
  - `--enable-api-key true|false`
  - `--lambda-timeout 30`
  - `--lambda-memory-size 256`
  - `--access-key-id ...` and `--secret-access-key ...` (optional; otherwise uses default AWS credentials/profile)
  - `--skip-aws-validate` to skip AWS STS/SES validation

The configure command validates that all required values for `deploy.js` are present and sane (e.g., email format, environment enum, memory/timeout bounds, CloudFormation template existence). If anything is missing or invalid, it will exit with a clear error before deployment.

### 3. Deploy to AWS

Deploy the entire infrastructure:

```bash
npm run deploy
```

The deployment script will:
- Create a CloudFormation stack
- Deploy the Lambda function
- Set up API Gateway
- Configure IAM roles and permissions
- Create SSM parameters for configuration

If you encounter AccessDenied errors for API Gateway (e.g., apigateway:PUT or apigateway:GET), make sure your IAM user/role has the required permissions or use a CloudFormation Service Role.

#### Recommended IAM setup (to avoid AccessDenied)

Option A — Grant the deployer user/role the needed permissions directly (least friction):

1. Attach a policy to your deployer principal with at least:
  - apigateway:GET, POST, PUT, DELETE, PATCH
  - lambda:*, logs:*, ssm:Get*/Put*, s3:*
  - iam:PassRole (scoped to roles passed to Lambda/API Gateway)
2. Example policy JSON: see `docs/iam/deployer-user-policy.json`

Option B — Use a CloudFormation Service Role (preferred in controlled environments):

1. Create an IAM role for CloudFormation with permissions to create API Gateway, Lambda, Logs, SSM, SES, S3, and limited IAM changes. Example policy: `docs/iam/cloudformation-service-role.json`
2. Alternatively, create this role automatically via the provided bootstrap stack:

```bash
# optional: override the role name
export CFN_SERVICE_ROLE_NAME=lambda-email-cfn-service-role

npm run bootstrap:iam
```

This creates the role using `cloudformation/iam-bootstrap.yaml`, outputs the RoleArn, and writes `CLOUDFORMATION_ROLE_ARN` to your `.env`.

3. Set this environment variable so deploy uses the role (if not already written by bootstrap):

```bash
export CLOUDFORMATION_ROLE_ARN=arn:aws:iam::<account-id>:role/<your-cfn-service-role>
npm run deploy
```

The deploy script will pass `RoleARN` to CloudFormation so stack creation uses that role, eliminating AccessDenied due to the caller lacking specific service permissions.

### 4. Verify Email Address

Before sending emails, verify your sender email address in the AWS SES console:

1. Go to AWS SES Console
2. Navigate to "Verified identities"
3. Add and verify your email address

## 📚 API Documentation

### Send Email Endpoint

**URL**: `POST /send-email`

**Headers**:
```
Content-Type: application/json
X-API-Key: <your-api-key> (if enabled)
```

### Request Examples

#### Simple Text Email

```json
{
  "to": "recipient@example.com",
  "subject": "Hello from AWS Lambda",
  "message": "This is a test email sent from AWS Lambda!"
}
```

#### HTML Email

```json
{
  "to": ["recipient1@example.com", "recipient2@example.com"],
  "subject": "HTML Newsletter",
  "message": "Plain text version",
  "htmlMessage": "<h1>Hello!</h1><p>This is an <strong>HTML</strong> email.</p>",
  "cc": ["manager@example.com"],
  "replyTo": "noreply@example.com"
}
```

#### Templated Email

```json
{
  "to": "user@example.com",
  "templateName": "WelcomeTemplate",
  "templateData": {
    "username": "John Doe",
    "activationUrl": "https://example.com/activate/123"
  }
}
```

### Response Format

#### Success Response (200)

```json
{
  "success": true,
  "messageId": "0000014a-f4d4-4f36-83bc-59a0b8d6f123",
  "message": "Email sent successfully"
}
```

#### Error Response (400/500)

```json
{
  "success": false,
  "error": "Missing required field: to",
  "message": "Failed to send email"
}
```

## 🔧 Configuration

The service supports multiple configuration methods with the following priority:

1. Environment variables
2. AWS Parameter Store
3. Default values

### Environment Variables

```bash
# AWS Configuration
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key

# Email Configuration
FROM_EMAIL=noreply@yourdomain.com
FROM_NAME=Your Service Name
REPLY_TO_EMAIL=support@yourdomain.com
SES_REGION=us-east-1

# API Configuration
ENABLE_API_KEY=true

# Lambda Configuration
LAMBDA_TIMEOUT=30
LAMBDA_MEMORY_SIZE=256
```

### AWS Parameter Store

Parameters are automatically stored in Parameter Store during deployment:

```
/lambda-email-service-dev/email/fromEmail
/lambda-email-service-dev/email/fromName
/lambda-email-service-dev/email/replyTo
/lambda-email-service-dev/notification/defaultSubject
/lambda-email-service-dev/notification/enableHtml
```

## 🏗️ Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Client App    │───▶│   API Gateway    │───▶│  Lambda Function │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │    CloudWatch    │    │   Amazon SES    │
                       │      Logs        │    │   (Email Service)│
                       └──────────────────┘    └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │Parameter Store  │
                                               │ (Configuration) │
                                               └─────────────────┘
```

## 🧪 Testing

### Unit Tests

Run the test suite:

```bash
npm test
```

### Manual Testing

Test the API endpoint using curl:

```bash
# Simple email
curl -X POST "https://your-api-id.execute-api.us-east-1.amazonaws.com/dev/send-email" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{
    "to": "test@example.com",
    "subject": "Test Email",
    "message": "This is a test email from AWS Lambda!"
  }'
```

### Integration Testing

```bash
# Test with multiple recipients
curl -X POST "https://your-api-id.execute-api.us-east-1.amazonaws.com/dev/send-email" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{
    "to": ["user1@example.com", "user2@example.com"],
    "subject": "Bulk Test Email",
    "message": "Testing bulk email functionality",
    "cc": ["admin@example.com"]
  }'
```

## 📦 Project Structure

```
awsLamdbaIntegration/
├── src/
│   ├── lambda/
│   │   └── emailNotification.js     # Main Lambda function
│   └── config/
│       └── configManager.js         # Configuration management
├── cloudformation/
│   └── template.yaml               # Infrastructure as Code
├── scripts/
│   ├── deploy.js                   # Deployment automation
│   └── configure.js                # Configuration setup
├── tests/                          # Test files
├── package.json                    # Dependencies and scripts
└── README.md                       # This file
```

## 🔐 Security Considerations

### IAM Permissions

The Lambda function has minimal required permissions:
- SES: Send email permissions
- SSM: Read configuration parameters
- CloudWatch: Log writing

### API Security

- Optional API key authentication
- CORS headers configured
- Input validation and sanitization
- Rate limiting through API Gateway

### Email Security

- Sender email verification required
- HTML content sanitization
- Bounce and complaint handling (recommended)

## 🚀 Deployment Options

### Development Environment

```bash
ENVIRONMENT=dev npm run deploy
```

### Staging Environment

```bash
ENVIRONMENT=staging npm run deploy
```

### Production Environment

```bash
ENVIRONMENT=prod npm run deploy
```

## 📊 Monitoring and Logging

### CloudWatch Logs

All Lambda execution logs are available in CloudWatch:
- Log Group: `/aws/lambda/lambda-email-service-{env}-email-notification`
- Retention: 14 days (configurable)

### Key Metrics

Monitor these CloudWatch metrics:
- `AWS/Lambda/Duration`: Function execution time
- `AWS/Lambda/Errors`: Error count
- `AWS/Lambda/Invocations`: Request count
- `AWS/ApiGateway/4XXError`: Client errors
- `AWS/ApiGateway/5XXError`: Server errors

### Alarms (Recommended)

Set up CloudWatch alarms for:
- High error rates (>5%)
- Long execution times (>10 seconds)
- API Gateway 5XX errors

## 🔧 Customization

### Adding New Email Templates

1. Create templates in SES Console
2. Update the `templateData` in your API calls
3. Configure template names in Parameter Store

### Custom Configuration

Add new configuration parameters:

1. Update `src/config/configManager.js`
2. Add parameters to CloudFormation template
3. Update deployment scripts

### Extending Functionality

The service can be extended with:
- Email scheduling (using SQS/EventBridge)
- Attachment support (using S3)
- Template management API
- Bounce/complaint handling
- Email analytics

## 🐛 Troubleshooting

### Common Issues

#### "Email not verified" Error

**Solution**: Verify your sender email in AWS SES Console

#### "Access Denied" Error

**Solution**: Check IAM permissions for SES and Parameter Store

#### "Function timeout" Error

**Solution**: Increase Lambda timeout in CloudFormation parameters

#### "API Key required" Error

**Solution**: Include `X-API-Key` header or disable API key authentication

### Debug Mode

Enable debug logging by setting environment variable:

```bash
DEBUG=true npm run deploy
```

### Logs Analysis

Check CloudWatch logs for detailed error information:

```bash
aws logs describe-log-groups --log-group-name-prefix "/aws/lambda/lambda-email-service"
```

## 📝 License

This project is licensed under the MIT License. See [LICENSE](LICENSE) file for details.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📞 Support

For support and questions:
- Create an issue in the repository
- Check the troubleshooting section
- Review AWS SES documentation

## 🔄 Changelog

### v1.0.0
- Initial release
- Basic email sending functionality
- API Gateway integration
- CloudFormation deployment
- Configuration management

---

**Built with ❤️ using AWS Lambda and Node.js**