require('dotenv').config();
const { SESClient, VerifyEmailIdentityCommand, ListIdentitiesCommand } = require('@aws-sdk/client-ses');

const sesClient = new SESClient({ region: process.env.AWS_REGION || 'us-east-1' });

async function verifyEmailAddress() {
    const testEmail = process.env.TEST_EMAIL || 'sensennium.kushal4@gmail.com';
    
    try {
        console.log(`📧 Initiating verification for email: ${testEmail}`);
        
        // Verify email identity
        const verifyCommand = new VerifyEmailIdentityCommand({
            EmailAddress: testEmail
        });
        
        await sesClient.send(verifyCommand);
        
        console.log('✅ Verification email sent successfully!');
        console.log(`📬 Check your inbox at ${testEmail} and click the verification link.`);
        console.log('⏰ After verification, test the API again with your verified email.');
        console.log('');
        console.log('🔗 You can also verify your email in the AWS SES Console:');
        console.log('   https://console.aws.amazon.com/ses/home?region=us-east-1#verified-senders-email:');
        
    } catch (error) {
        console.error('❌ Error:', error.message);
        
        if (error.code === 'AlreadyExistsException') {
            console.log('💡 This email address is already pending verification or verified.');
        } else if (error.message.includes('not authorized')) {
            console.log('💡 Please verify your email manually in the AWS SES Console:');
            console.log('   1. Go to: https://console.aws.amazon.com/ses/home?region=us-east-1#verified-senders-email:');
            console.log('   2. Click "Verify a New Email Address"');
            console.log(`   3. Enter: ${testEmail}`);
            console.log('   4. Click "Verify This Email Address"');
            console.log('   5. Check your email and click the verification link');
        }
    }
}

verifyEmailAddress();