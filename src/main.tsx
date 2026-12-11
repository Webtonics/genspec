import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bindHousePracticeToTags } from './store/housePracticeSync';
import { bindModeToDocument } from './store/uiStore';
import './index.css';

bindModeToDocument();
bindHousePracticeToTags();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
