const https = require('https');
const env = require('dotenv');
const path = require('path');

// Load environment variables
env.config({ path: path.join(__dirname, '.env') });

async function testApiKeyHeader(headerName) {
    const apiEndpoint = process.env.EMAIL_API_ENDPOINT;
    const apiKey = process.env.API_KEY;
    const testEmail = process.env.TEST_EMAIL;
    
    const emailData = {
        to: testEmail,
        subject: 'Debug Test Email',
        message: 'This is a debug test to check if the API is working correctly.'
    };
    
    const url = new URL(apiEndpoint);
    const postData = JSON.stringify(emailData);
    
    const headers = {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
    };
    
    headers[headerName] = apiKey;
    
    const options = {
        hostname: url.hostname,
        port: 443,
        path: url.pathname,
        method: 'POST',
        headers: headers
    };
    
    console.log(`🧪 Testing with header: ${headerName}`);
    console.log('Headers:', JSON.stringify(headers, null, 2));
    
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            
            res.on('data', chunk => {
                data += chunk;
            });
            
            res.on('end', () => {
                console.log(`Status Code: ${res.statusCode}`);
                console.log('Response Body:', data);
                console.log('');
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

async function runTests() {
    console.log('🔍 Testing different API key header formats:');
    console.log('API Endpoint:', process.env.EMAIL_API_ENDPOINT);
    console.log('API Key:', process.env.API_KEY ? `${process.env.API_KEY.substring(0, 4)}****` : 'NOT SET');
    console.log('');
    
    // Test different header formats
    const headerVariations = [
        'x-api-key',
        'X-API-Key',
        'X-Api-Key',
        'api-key'
    ];
    
    for (const header of headerVariations) {
        try {
            await testApiKeyHeader(header);
        } catch (error) {
            console.error(`Error testing ${header}:`, error.message);
        }
    }
}

runTests().catch(console.error);