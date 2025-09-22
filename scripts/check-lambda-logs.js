require('dotenv').config();
const AWS = require('aws-sdk');

// Configure AWS SDK
const cloudWatchLogs = new AWS.CloudWatchLogs({
    region: process.env.AWS_REGION || 'us-east-1'
});

const logGroupName = '/aws/lambda/lambda-email-service-dev-email-notification';

async function checkLogs() {
    try {
        console.log('🔍 Checking Lambda function logs...');
        
        // Get log streams
        const logStreams = await cloudWatchLogs.describeLogStreams({
            logGroupName: logGroupName,
            orderBy: 'LastEventTime',
            descending: true,
            limit: 5
        }).promise();
        
        if (!logStreams.logStreams || logStreams.logStreams.length === 0) {
            console.log('❌ No log streams found');
            return;
        }
        
        console.log(`📊 Found ${logStreams.logStreams.length} log streams`);
        
        // Get recent log events from the most recent stream
        const mostRecentStream = logStreams.logStreams[0];
        console.log(`📋 Checking stream: ${mostRecentStream.logStreamName}`);
        
        const logEvents = await cloudWatchLogs.getLogEvents({
            logGroupName: logGroupName,
            logStreamName: mostRecentStream.logStreamName,
            limit: 50,
            startFromHead: false
        }).promise();
        
        if (!logEvents.events || logEvents.events.length === 0) {
            console.log('❌ No log events found');
            return;
        }
        
        console.log(`\n📝 Recent Log Events (${logEvents.events.length} events):`);
        console.log('═'.repeat(80));
        
        logEvents.events.forEach((event, index) => {
            const timestamp = new Date(event.timestamp).toISOString();
            console.log(`[${index + 1}] ${timestamp}`);
            console.log(`${event.message}`);
            console.log('-'.repeat(40));
        });
        
    } catch (error) {
        console.error('❌ Error checking logs:', error.message);
        if (error.code === 'ResourceNotFoundException') {
            console.log('💡 Log group not found. This might indicate the Lambda function hasn\'t been invoked yet or there\'s an issue with the function.');
        }
    }
}

checkLogs();