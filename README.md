# Gemini Live Audio Translation Prototype

This is a real-time audio translation prototype using Google's **Gemini Multimodal Live API**.

## Prerequisites

1.  **Node.js** (v18+)
2.  **Google Gemini API Key** (with access to `gemini-2.0-flash-exp`).

## Setup

### 1. Server Setup

Navigate to the `server` directory and install dependencies:

```bash
cd server
npm install
```

Create a `.env` file in the `server` directory (if not exists) and add your API Key:

```env
GEMINI_API_KEY=your_actual_api_key_here
```

Start the server:

```bash
npm run dev
# Server will start on http://localhost:3000
```

### 2. Client Setup

Open a new terminal, navigate to the `client` directory and install dependencies:

```bash
cd client
npm install
```

Start the frontend:

```bash
npm run dev
# Client will usually start on http://localhost:5173
```

## Usage

1.  Open the client URL in your browser.
2.  Click **"Connect"** to establish a WebSocket connection to your local server (which connects to Gemini).
3.  Click the **Microphone** icon to start recording.
4.  Speak in **English** or **Chinese**.
5.  Wait a moment; Gemini will translate and speak back in the target language.

## Architecture

*   **Frontend**: React + Vite + Web Audio API (AudioWorklet). Captures 16kHz PCM audio and plays back 24kHz PCM audio.
*   **Backend**: Node.js + Express + `ws`. Acts as a secure proxy to the Gemini Live API, protecting your API key.
