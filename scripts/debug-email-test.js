const https = require('https');
const env = require('dotenv');
const path = require('path');

// Load environment variables
env.config({ path: path.join(__dirname, '.env') });

async function testEmailAPI() {
    const apiEndpoint = process.env.EMAIL_API_ENDPOINT;
    const apiKey = process.env.API_KEY;
    const testEmail = process.env.TEST_EMAIL;
    
    console.log('🔍 Debug Information:');
    console.log('API Endpoint:', apiEndpoint);
    console.log('API Key:', apiKey ? `${apiKey.substring(0, 4)}****` : 'NOT SET');
    console.log('Test Email:', testEmail);
    console.log('');
    
    const emailData = {
        to: testEmail,
        subject: 'Debug Test Email',
        message: 'This is a debug test to check if the API is working correctly.'
    };
    
    const url = new URL(apiEndpoint);
    const postData = JSON.stringify(emailData);
    
    const options = {
        hostname: url.hostname,
        port: 443,
        path: url.pathname,
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
            'X-API-Key': apiKey
        }
    };
    
    console.log('🚀 Request Details:');
    console.log('Method:', options.method);
    console.log('URL:', `https://${options.hostname}${options.path}`);
    console.log('Headers:', options.headers);
    console.log('Body:', postData);
    console.log('');
    
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let body = '';
            
            res.on('data', (chunk) => {
                body += chunk;
            });
            
            res.on('end', () => {
                console.log('📥 Response:');
                console.log('Status Code:', res.statusCode);
                console.log('Headers:', res.headers);
                console.log('Body:', body);
                
                try {
                    const response = JSON.parse(body);
                    resolve({ statusCode: res.statusCode, body: response });
                } catch (error) {
                    resolve({ statusCode: res.statusCode, body: body });
                }
            });
        });
        
        req.on('error', (error) => {
            console.error('❌ Request Error:', error);
            reject(error);
        });
        
        req.write(postData);
        req.end();
    });
}

// Run the test
testEmailAPI()
    .then(result => {
        if (result.statusCode === 200) {
            console.log('✅ Test passed!');
        } else {
            console.log('❌ Test failed with status:', result.statusCode);
        }
    })
    .catch(error => {
        console.error('❌ Test error:', error);
    });