# AWS Lambda Email Service - Key Learnings & Troubleshooting Guide

## 1. Project Overview
- **Goal:** Build a fully automated AWS Lambda email notification service with API Gateway, SES, and CloudFormation.
- **Tech Stack:** Node.js, AWS SDK v3, CloudFormation, SES, API Gateway, IAM, SSM, S3.

---

## 2. Configuration & Automation
- **.env-first Configuration:** Scripts (`configure.js`, `deploy.js`) read from `.env` by default, with CLI override support.
- **Validation:** Pre-validates all required configs before deployment to avoid runtime errors.
- **CloudFormation Service Role:** Automated creation and use of service roles for stack operations.
- **Zero Manual Steps:** All AWS resources (IAM, Lambda, API Gateway, SES, SSM, S3) are provisioned via CloudFormation.

---

## 3. Lambda & API Gateway Integration
- **Inline Lambda Code:** Lambda function code is embedded directly in the CloudFormation template using `ZipFile`.
- **Handler Path:** Must use `index.handler` for inline code, not a file path (e.g., `src/lambda/emailNotification.handler`).
- **Node.js AWS SDK v3:** Use `@aws-sdk/client-ses` for SES integration.
- **API Gateway:** Configured for REST API, CORS, and optional API key authentication.
- **Usage Plan & API Key:** API key and usage plan are conditionally created based on config.

---

## 4. Common Issues & Solutions
### a. API Gateway 403 Forbidden
- **Cause:** API key missing or incorrect, or Lambda permission misconfigured.
- **Fix:** Ensure `ApiKeyRequired` is set, and Lambda permission `SourceArn` matches API Gateway resource.

### b. API Gateway 502 Internal Server Error
- **Cause:** Lambda handler path incorrect, or code/module import error.
- **Fix:** Use `index.handler` for inline code. Ensure all required modules are available and imported correctly.

### c. Lambda ImportModuleError
- **Cause:** Handler path or module name mismatch.
- **Fix:** Inline code must export `exports.handler`. Do not use file-based handler path for inline code.

### d. SES Email Not Verified
- **Cause:** SES sandbox mode requires sender/recipient email verification.
- **Fix:** Manually verify email in AWS SES console. Production use requires SES sandbox exit.

### e. CloudFormation Stack Rollback
- **Cause:** Invalid property in template (e.g., unsupported TracingConfig), or update restrictions (e.g., StageName).
- **Fix:** Remove unsupported properties, delete and recreate stack if necessary.

---

## 5. Debugging & Validation Scripts
- `debug-email-test.js`: Test API endpoint and log detailed request/response.
- `check-lambda-logs.js`: Fetch and display recent Lambda CloudWatch logs.
- `verify-email-address.js`: Helper for SES email verification (requires IAM permissions).
- `delete-stack.js`: Safely delete CloudFormation stack if stuck in rollback.

---

## 6. Best Practices
- **Infrastructure as Code:** Use CloudFormation for all AWS resources.
- **Environment Variables:** Centralize config in `.env` and SSM Parameter Store.
- **Error Handling:** Return clear error messages and status codes from Lambda.
- **Security:** Use least-privilege IAM roles and API key authentication.
- **Monitoring:** Enable CloudWatch logging for Lambda and API Gateway.
- **Documentation:** Maintain a learnings and troubleshooting guide for future reference.

---

## 7. Reference Architecture
```
Internet → API Gateway → Lambda → SES → Email Delivery
           ↓
        API Key Auth
           ↓
     CloudFormation Stack
           ↓
    [IAM Roles, S3 Bucket, SSM Parameters]
```

---

## 8. Manual Steps (if IAM permissions are missing)
- **SES Email Verification:**
  1. Go to AWS SES Console: https://console.aws.amazon.com/ses/home?region=us-east-1#verified-senders-email:
  2. Click "Verify a New Email Address"
  3. Enter your email address
  4. Click "Verify This Email Address"
  5. Check your inbox and click the verification link

---

## 9. Final Status
- **API Gateway:** Working
- **Lambda:** Working
- **SES:** Working (after email verification)
- **Automation:** Complete
- **Production Ready:** Yes (pending SES sandbox exit for unrestricted email sending)

---

*Documented: September 2025*
*Author: Kushal Bhattacharya *