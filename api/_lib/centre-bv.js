'use strict';

/**
 * Connexion serveur d'Oramail au Centre BV.
 * Ce module est exécuté côté serveur, jamais dans /public.
 */

const CENTRE_BV_APP_NAME = 'Oramail';
const CENTRE_BV_APP_ID = 'oramail20222026';

const CENTRE_BV_URL =
  'https://script.google.com/macros/s/AKfycbzFS8TRVz9K4To6MhIxxOcagcWhxhieQM6a6anCoepZlFfnu65QEXOgiYMnJkveCbtr/exec';

async function sendToCentreBV(request = {}) {
  if (typeof request.message !== 'string' || !request.message.trim()) {
    throw new Error('Le message destiné au Centre BV est obligatoire.');
  }

  if (typeof request.explanation !== 'string' || !request.explanation.trim()) {
    throw new Error("L'explication destinée au Centre BV est obligatoire.");
  }

  const payload = {
    application: CENTRE_BV_APP_NAME,
    application_id: CENTRE_BV_APP_ID,
    message: request.message.trim(),
    explanation: request.explanation.trim(),
    type: typeof request.type === 'string' && request.type.trim()
      ? request.type.trim()
      : 'message',
    sent_at: new Date().toISOString(),
  };

  const response = await fetch(CENTRE_BV_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });

  const raw = await response.text();

  if (!response.ok) {
    throw new Error(`Centre BV : erreur HTTP ${response.status}.`);
  }

  let result;
  try {
    result = raw ? JSON.parse(raw) : null;
  } catch {
    result = raw;
  }

  if (result && typeof result === 'object' && result.error) {
    throw new Error(String(result.error));
  }

  return {
    ok: true,
    application: CENTRE_BV_APP_NAME,
    application_id: CENTRE_BV_APP_ID,
    response: result,
  };
}

module.exports = {
  CENTRE_BV_APP_NAME,
  CENTRE_BV_APP_ID,
  CENTRE_BV_URL,
  sendToCentreBV,
};
