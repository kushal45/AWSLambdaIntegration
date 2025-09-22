const fetch = require('node-fetch');

async function testEmailService() {
    const apiEndpoint = 'https://84iyy511p5.execute-api.us-east-1.amazonaws.com/dev/send-email';
    const apiKey = 'b4c3jjs5rc';
    
    const emailData = {
        to: 'bhattacharya.kushal1993@gmail.com', // Your email address
        subject: 'Test Email from AWS Lambda Service',
        message: 'Hello! This is a test email sent from your new AWS Lambda email notification service. If you receive this, everything is working correctly!',
        isHtml: false
    };
    
    try {
        console.log('🚀 Sending test email...');
        console.log('API Endpoint:', apiEndpoint);
        console.log('Email Data:', emailData);
        
        const response = await fetch(apiEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-Key': apiKey
            },
            body: JSON.stringify(emailData)
        });
        
        const result = await response.json();
        
        console.log('\n📊 Response Status:', response.status);
        console.log('📝 Response Body:', JSON.stringify(result, null, 2));
        
        if (response.ok && result.success) {
            console.log('✅ Email sent successfully!');
            console.log('📬 Message ID:', result.messageId);
        } else {
            console.log('❌ Email sending failed');
            console.log('Error:', result.error || 'Unknown error');
        }
        
    } catch (error) {
        console.error('❌ Test failed:', error.message);
    }
}

// Install node-fetch if needed, then run the test
if (require.main === module) {
    testEmailService();
}

module.exports = testEmailService;