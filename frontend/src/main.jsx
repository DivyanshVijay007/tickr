import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App';
import { wakeServer } from './api';
import { AuthProvider } from './context/AuthContext';
import { TimerProvider } from './context/TimerContext';
import './index.css';

// Start waking the (free-plan) backend as soon as the site opens
wakeServer();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <TimerProvider>
          <App />
          <Toaster position="top-right" toastOptions={{ style: { fontSize: '14px', borderRadius: '10px' } }} />
        </TimerProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
