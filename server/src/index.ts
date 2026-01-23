import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import cors from 'cors';
import { GoogleAuth } from 'google-auth-library';

dotenv.config();

const app = express();
const port = 3000;

// Configuration
const PROJECT_ID = process.env.GCLOUD_PROJECT;
const LOCATION = process.env.GCLOUD_LOCATION || 'us-central1';
const MODEL = "gemini-live-2.5-flash-native-audio";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'http://localhost:5173';

app.use(cors({
    origin: ALLOWED_ORIGIN
}));

if (!PROJECT_ID) {
    console.error("GCLOUD_PROJECT is not set in .env");
    process.exit(1);
}

const server = app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
});

const wss = new WebSocketServer({ 
    server,
    verifyClient: (info, cb) => {
        const origin = info.origin;
        if (origin !== ALLOWED_ORIGIN) {
            console.log(`Refused connection from unauthorized origin: ${origin}`);
            cb(false, 403, 'Unauthorized');
        } else {
            cb(true);
        }
    }
});

wss.on('connection', async (ws) => {
    console.log('Client connected');

    try {
        const auth = new GoogleAuth({
            scopes: ['https://www.googleapis.com/auth/cloud-platform']
        });
        const client = await auth.getClient();
        const accessToken = await client.getAccessToken();
        const token = accessToken.token;

        if (!token) {
            console.error('Failed to get access token');
            ws.close();
            return;
        }

        const host = `us-central1-aiplatform.googleapis.com`;
        const path = `/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent`;
        const url = `wss://${host}${path}`;
        console.log(`Connecting to Vertex AI at: ${url}`);

        const geminiWs = new WebSocket(url, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        geminiWs.on('open', () => {
            console.log('Connected to Vertex AI Live API');
            
            // Vertex AI requires the full resource name for the model in the setup
            const modelResourceName = `projects/${PROJECT_ID}/locations/${LOCATION}/publishers/google/models/${MODEL}`;

            const setupMessage = {
                setup: {
                    model: modelResourceName,
                    tools: [
                        {
                            googleSearch: {} 
                        }
                    ],
                    generationConfig: {
                        responseModalities: ["AUDIO"]
                    },
                    systemInstruction: {
                        parts: [
                            {
                                text: "You are a helpful translator. Your task is to translate whatever I say into Chinese if I speak English, and into English if I speak Chinese. Do not respond to the content, just translate it. If the input is not clear, ask for clarification in the same language."
                            }
                        ]
                    }
                }
            };
            geminiWs.send(JSON.stringify(setupMessage));
        });

        geminiWs.on('message', (data: Buffer) => {
            try {
                const response = JSON.parse(data.toString());
                ws.send(JSON.stringify(response));
            } catch (e) {
                console.error("Error parsing Gemini message", e);
            }
        });

        geminiWs.on('close', (code, reason) => {
            console.log(`Gemini connection closed. Code: ${code}, Reason: ${reason.toString()}`);
            ws.close();
        });

        geminiWs.on('error', (error) => {
            console.error('Gemini WebSocket error:', error);
            ws.close();
        });

        ws.on('message', (message: Buffer) => {
            try {
                const data = JSON.parse(message.toString());
                if (data.realtimeInput) {
                    geminiWs.send(JSON.stringify({
                        realtime_input: {
                            media_chunks: [
                                {
                                    mime_type: "audio/pcm",
                                    data: data.realtimeInput.mediaChunks[0].data
                                }
                            ]
                        }
                    }));
                }
            } catch (e) {
                console.error("Error parsing client message", e);
            }
        });

        ws.on('close', () => {
            console.log('Client disconnected');
            if (geminiWs.readyState === WebSocket.OPEN) {
                geminiWs.close();
            }
        });

    } catch (err) {
        console.error("Error initializing Vertex AI connection:", err);
        ws.close();
    }
});