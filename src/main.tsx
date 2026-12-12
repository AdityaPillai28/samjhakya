import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { StoreProvider } from './api';
// self-hosted, so the type is right even when the venue Wi-Fi is not
import '@fontsource-variable/anek-latin/wdth.css';
import '@fontsource-variable/anek-devanagari/index.css';
import '@fontsource-variable/anek-kannada/index.css';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
