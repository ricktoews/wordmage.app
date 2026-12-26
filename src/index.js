import React from 'react';
import { preloadVocabulary } from './utils/vocabulary';
import { migrateRemovedTheme } from './utils/themes';
import { createRoot } from 'react-dom/client'; // Updated import
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import './public-content/public.css';
import reportWebVitals from './reportWebVitals';

const initialPathname = window.location.pathname;
migrateRemovedTheme();

createRoot(document.getElementById('root')).render(
	<React.StrictMode>
		<BrowserRouter>
			<App entryPath={initialPathname} />
		</BrowserRouter>
	</React.StrictMode>
);

preloadVocabulary();
reportWebVitals();
