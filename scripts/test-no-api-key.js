const https = require('https');
const env = require('dotenv');
const path = require('path');

// Load environment variables
env.config({ path: path.join(__dirname, '.env') });

async function testWithoutApiKey() {
    const apiEndpoint = process.env.EMAIL_API_ENDPOINT;
    const testEmail = process.env.TEST_EMAIL;
    
    const emailData = {
        to: testEmail,
        subject: 'Debug Test Email (No API Key)',
        message: 'Testing without API key to see if it reaches Lambda.'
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
            'Content-Length': Buffer.byteLength(postData)
            // No API key header
        }
    };
    
    console.log('🧪 Testing without API key:');
    console.log('Headers:', JSON.stringify(options.headers, null, 2));
    
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            
            res.on('data', chunk => {
                data += chunk;
            });
            
            res.on('end', () => {
                console.log(`Status Code: ${res.statusCode}`);
                console.log('Response Headers:', JSON.stringify(res.headers, null, 2));
                console.log('Response Body:', data);
                resolve({
                    statusCode: res.statusCode,
                    body: data,
                    headers: res.headers
                });
            });
        });
        
        req.on('error', (error) => {
            console.error('Request error:', error);
            reject(error);
        });
        
        req.write(postData);
        req.end();
    });
}

testWithoutApiKey().catch(console.error);