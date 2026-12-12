/**
 * Connexion de Oramail au Centre BV.
 *
 * Ce module est autonome : il ne modifie pas le jeu et n'envoie rien tant que
 * sendToCentreBV(...) n'est pas appelé explicitement.
 *
 * APP_ID identifie publiquement l'application ; ce n'est PAS un secret.
 * Ne place jamais de clé privée ou de jeton secret dans le code navigateur.
 */

export const CENTRE_BV_APP_NAME = 'Oramail';
export const CENTRE_BV_APP_ID = 'oramail20222026';

export const CENTRE_BV_URL =
  'https://script.google.com/macros/s/AKfycbzFS8TRVz9K4To6MhIxxOcagcWhxhieQM6a6anCoepZlFfnu65QEXOgiYMnJkveCbtr/exec';

export interface CentreBVMessage {
  /** Le texte exact que Oramail veut transmettre. */
  message: string;
  /** Le contexte et l'explication de la demande. */
  explanation: string;
  /** Facultatif : catégorie ou type de demande. */
  type?: string;
}

export interface CentreBVPayload {
  application: string;
  application_id: string;
  message: string;
  explanation: string;
  type: string;
  sent_at: string;
}

/**
 * Transmet une demande au Web App Google Apps Script du Centre BV.
 *
 * IMPORTANT : le mode no-cors est utilisé pour permettre l'envoi depuis le
 * navigateur malgré les restrictions CORS possibles de Google Apps Script.
 * Le navigateur ne peut donc pas lire la réponse du serveur : une résolution
 * de cette fonction signifie seulement que la requête a été remise au réseau,
 * pas que le Centre BV l'a acceptée ou traitée.
 */
export async function sendToCentreBV(
  request: CentreBVMessage,
): Promise<{ sent: true; payload: CentreBVPayload }> {
  if (!request || typeof request.message !== 'string' || !request.message.trim()) {
    throw new Error('Le message destiné au Centre BV est obligatoire.');
  }

  if (typeof request.explanation !== 'string' || !request.explanation.trim()) {
    throw new Error("L'explication destinée au Centre BV est obligatoire.");
  }

  const payload: CentreBVPayload = {
    application: CENTRE_BV_APP_NAME,
    application_id: CENTRE_BV_APP_ID,
    message: request.message,
    explanation: request.explanation,
    type: request.type?.trim() || 'message',
    sent_at: new Date().toISOString(),
  };

  await fetch(CENTRE_BV_URL, {
    method: 'POST',
    mode: 'no-cors',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  return { sent: true, payload };
}
