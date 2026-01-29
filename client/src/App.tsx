import { useRef, useEffect } from 'react'
import { Mic, MicOff } from 'lucide-react'
import { useAudioStream } from './hooks/useAudioStream'
import './App.css'

function App() {
  const { isConnected, isPlaying, transcript, connect, disconnect, startAudio, stopAudio } = useAudioStream();
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [transcript]);

  const handleToggleConnection = () => {
    if (isConnected) {
      disconnect();
    } else {
      connect();
    }
  };

  const handleToggleRecord = async () => {
    if (isPlaying) {
      stopAudio();
    } else {
      await startAudio();
    }
  };

  return (
    <div className="app-container">
      <div className="status-bar">
        <div className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Connected to Server' : 'Disconnected'}
        </div>
      </div>

      <div className="main-controls">
        <h1>Gemini Live Translator</h1>
        <p className="description">
          Speak in English or Chinese. I will translate for you.
        </p>

        <div className="controls">
          <button 
            className={`control-btn ${isConnected ? 'active' : ''}`}
            onClick={handleToggleConnection}
          >
            {isConnected ? 'Disconnect' : 'Connect'}
          </button>

          <button 
            className={`record-btn ${isPlaying ? 'recording' : ''}`}
            onClick={handleToggleRecord}
            disabled={!isConnected}
          >
            {isPlaying ? <MicOff size={32} /> : <Mic size={32} />}
          </button>
        </div>

        <div className="transcript-container">
          {transcript.map((item, index) => {
            // Create a unique key using role, index and a slice of text
            const key = `${item.role}-${index}-${item.text.substring(0, 10)}`;
            return (
              <div key={key} className={`caption-block ${item.role}`}>
                <span className="caption-label">{item.role === 'user' ? 'You' : 'Gemini'}:</span>
                <p className="caption-text">
                  {item.text}
                  {item.isStreaming && <span className="streaming-cursor">|</span>}
                </p>
              </div>
            );
          })}
          <div ref={transcriptEndRef} />
        </div>
        
        {isPlaying && (
            <div className="visualizer">
                <div className="pulse-ring"></div>
                <p>Listening...</p>
            </div>
        )}
      </div>
    </div>
  )
}

export default App
