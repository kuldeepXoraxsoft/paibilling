import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import './index.css';
import { ChakraProvider } from '@chakra-ui/react';
import theme from './theme';
import { AuthProvider } from './context/AuthContext';
import { BrandingProvider } from './context/BrandingContext';
import App from './App';
import { initializeSentry } from './sentry';

initializeSentry();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <BrandingProvider>
    <ChakraProvider theme={theme} toastOptions={{ defaultOptions: { position: 'bottom-right' } }}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ChakraProvider>
    </BrandingProvider>
);
