#!/usr/bin/env node

const AWS = require('aws-sdk');
const path = require('path');
const env = require('dotenv');

// Load environment variables
const envPath = path.join(__dirname, '.env');
console.log(`Loading environment variables from: ${envPath}`);
env.config({ path: envPath });

const config = {
    projectName: 'lambda-email-service',
    environment: process.env.ENVIRONMENT || 'dev',
    region: process.env.AWS_REGION || 'us-east-1'
};

config.stackName = `${config.projectName}-${config.environment}`;

// Set AWS region
AWS.config.update({ region: config.region });
const cloudformation = new AWS.CloudFormation({ region: config.region });

async function deleteStack() {
    try {
        console.log(`🗑️  Attempting to delete CloudFormation stack: ${config.stackName}`);
        
        // Check if stack exists first
        try {
            const describeResult = await cloudformation.describeStacks({
                StackName: config.stackName
            }).promise();
            
            const stackStatus = describeResult.Stacks[0].StackStatus;
            console.log(`📊 Current stack status: ${stackStatus}`);
            
            if (stackStatus === 'DELETE_IN_PROGRESS') {
                console.log('⏳ Stack deletion is already in progress. Waiting...');
                await waitForDeletion();
                return;
            }
            
        } catch (error) {
            if (error.code === 'ValidationError' && error.message.includes('does not exist')) {
                console.log('✅ Stack does not exist. Nothing to delete.');
                return;
            }
            throw error;
        }
        
        // Delete the stack
        await cloudformation.deleteStack({
            StackName: config.stackName
        }).promise();
        
        console.log('🚀 Stack deletion initiated. Waiting for completion...');
        await waitForDeletion();
        
    } catch (error) {
        console.error('❌ Failed to delete stack:', error.message);
        process.exit(1);
    }
}

async function waitForDeletion() {
    const maxAttempts = 60; // 10 minutes
    let attempts = 0;
    
    while (attempts < maxAttempts) {
        try {
            const result = await cloudformation.describeStacks({
                StackName: config.stackName
            }).promise();
            
            const status = result.Stacks[0].StackStatus;
            console.log(`   Status: ${status}`);
            
            if (status === 'DELETE_COMPLETE') {
                console.log('✅ Stack deleted successfully!');
                return;
            }
            
            if (status === 'DELETE_FAILED') {
                console.error('❌ Stack deletion failed');
                process.exit(1);
            }
            
        } catch (error) {
            if (error.code === 'ValidationError' && error.message.includes('does not exist')) {
                console.log('✅ Stack deleted successfully!');
                return;
            }
            console.error('Error checking stack status:', error.message);
        }
        
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
    }
    
    console.error('❌ Timeout waiting for stack deletion');
    process.exit(1);
}

// Run the deletion
deleteStack();