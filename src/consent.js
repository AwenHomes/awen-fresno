/**
 * TCPA consent copy recorded with each lead.
 * Version 1 used "Awen Energy LLC". Version 2 uses "Awen Energy" after the
 * LLC was administratively terminated. Keep prior versions in history.
 */

export const CONSENT_VERSION = "2";

export const CONSENT_TEXT_V1 =
  "By checking the applicable boxes below, I provide my prior express written consent to allow Awen Energy LLC to contact me at the phone number and/or email address I provided above for marketing purposes regarding solar energy products and services, using the specific methods I select. Awen Energy LLC may use automated telephone dialing systems, prerecorded or artificial voice messages, and/or automated text messages (SMS/MMS). I understand that:";

export const CONSENT_TEXT =
  "By checking the applicable boxes below, I provide my prior express written consent to allow Awen Energy to contact me at the phone number and/or email address I provided above for marketing purposes regarding solar energy products and services, using the specific methods I select. Awen Energy may use automated telephone dialing systems, prerecorded or artificial voice messages, and/or automated text messages (SMS/MMS). I understand that:";

export const CONSENT_HISTORY = [
  { version: "1", text: CONSENT_TEXT_V1 },
  { version: "2", text: CONSENT_TEXT },
];
