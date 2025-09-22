#!/usr/bin/env node

const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');
const env = require('dotenv');

async function main() {
  const envPath = path.join(__dirname, '../.env');
  env.config({ path: envPath });

  const region = process.env.AWS_REGION || 'us-east-1';
  const roleName = process.env.CFN_SERVICE_ROLE_NAME || 'lambda-email-cfn-service-role';
  const stackName = `iam-bootstrap-${roleName}`;
  const templatePath = path.join(__dirname, '../cloudformation/iam-bootstrap.yaml');

  if (!fs.existsSync(templatePath)) {
    console.error(`[bootstrap-iam] ERROR: Template not found at ${templatePath}`);
    process.exit(1);
  }

  AWS.config.update({ region });
  const cfn = new AWS.CloudFormation({ region });

  const templateBody = fs.readFileSync(templatePath, 'utf8');

  const params = {
    StackName: stackName,
    TemplateBody: templateBody,
    Parameters: [
      { ParameterKey: 'RoleName', ParameterValue: roleName }
    ],
    Capabilities: ['CAPABILITY_NAMED_IAM']
  };

  try {
    // Create or update stack
    let action = 'create';
    try {
      await cfn.describeStacks({ StackName: stackName }).promise();
      action = 'update';
    } catch (e) {
      if (!(e.code === 'ValidationError' && e.message.includes('does not exist'))) throw e;
    }

    if (action === 'create') {
      console.log(`[bootstrap-iam] Creating stack ${stackName}...`);
      const res = await cfn.createStack(params).promise();
      await waitFor(cfn, res.StackId, 'CREATE_COMPLETE');
      console.log('[bootstrap-iam] ✅ Stack created');
    } else {
      console.log(`[bootstrap-iam] Updating stack ${stackName}...`);
      try {
        const res = await cfn.updateStack(params).promise();
        await waitFor(cfn, res.StackId, 'UPDATE_COMPLETE');
        console.log('[bootstrap-iam] ✅ Stack updated');
      } catch (e) {
        if (e.message && e.message.includes('No updates are to be performed')) {
          console.log('[bootstrap-iam] ℹ️  No updates needed');
        } else {
          throw e;
        }
      }
    }

    // Get outputs
    const out = await cfn.describeStacks({ StackName: stackName }).promise();
    const outputs = out.Stacks[0].Outputs || [];
    const roleArn = (outputs.find(o => o.OutputKey === 'RoleArn') || {}).OutputValue;
    if (!roleArn) {
      console.error('[bootstrap-iam] ERROR: Could not find RoleArn in stack outputs');
      process.exit(1);
    }
    console.log(`[bootstrap-iam] RoleArn: ${roleArn}`);

    // Write to .env
    let envContent = '';
    if (fs.existsSync(envPath)) envContent = fs.readFileSync(envPath, 'utf8');
    const lines = envContent.split('\n').filter(Boolean);
    const other = lines.filter(l => !l.startsWith('CLOUDFORMATION_ROLE_ARN='));
    other.push(`CLOUDFORMATION_ROLE_ARN=${roleArn}`);
    fs.writeFileSync(envPath, other.join('\n') + '\n');
    console.log(`[bootstrap-iam] ✅ Wrote CLOUDFORMATION_ROLE_ARN to ${envPath}`);

  } catch (err) {
    console.error('[bootstrap-iam] Failed:', err);
    process.exit(1);
  }
}

async function waitFor(cfn, stackId, target) {
  while (true) {
    const res = await cfn.describeStacks({ StackName: stackId }).promise();
    const status = res.Stacks[0].StackStatus;
    console.log(`[bootstrap-iam]   Status: ${status}`);
    if (status === target) return;
    if (status.includes('FAILED') || status.includes('ROLLBACK')) {
      throw new Error(`Stack operation failed: ${status}`);
    }
    await new Promise(r => setTimeout(r, 8000));
  }
}

if (require.main === module) {
  main();
}
