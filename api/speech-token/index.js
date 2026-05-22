const https = require('https');

module.exports = async function (context, req) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    context.res = { status: 204, headers: corsHeaders };
    return;
  }

  const speechKey = process.env.AZURE_SPEECH_KEY;
  const speechRegion = process.env.AZURE_SPEECH_REGION;

  if (!speechKey || !speechRegion) {
    context.res = {
      status: 500,
      body: JSON.stringify({ error: 'Speech service not configured' }),
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    };
    return;
  }

  // Fetch a short-lived token from Azure (valid for 10 minutes)
  const tokenUrl = `https://${speechRegion}.api.cognitive.microsoft.com/sts/v1.0/issueToken`;

  try {
    const token = await new Promise((resolve, reject) => {
      const options = {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': speechKey,
          'Content-Length': '0',
        },
      };

      const request = https.request(tokenUrl, options, (response) => {
        let data = '';
        response.on('data', (chunk) => { data += chunk; });
        response.on('end', () => {
          if (response.statusCode === 200) {
            resolve(data);
          } else {
            reject(new Error(`Token fetch failed: ${response.statusCode} ${data}`));
          }
        });
      });

      request.on('error', reject);
      request.end();
    });

    context.res = {
      status: 200,
      body: JSON.stringify({ token, region: speechRegion }),
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    };
  } catch (err) {
    context.res = {
      status: 500,
      body: JSON.stringify({ error: err.message }),
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    };
  }
};
