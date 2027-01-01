// Public connection settings for the standalone SLFA League App.
// This app uses its own Supabase project; do not point it at the Koroma Leone Tech website database.
// The publishable key and the VAPID public key are safe to share in the browser.
// Never put a secret or private key here.
window.SLFA_CONFIG = {
  supabaseUrl: "https://ticcaervmjdzbprdpxxv.supabase.co",
  supabasePublishableKey: "sb_publishable_WSlNd0DeyV4Z0vM3fM28iA_c5BIYRiL",
  vapidPublicKey: "BKbuEa_ncIJMsRdwADApIih27ahESzECIg7X8eJHlkr7Pelx4YuqNweAr0O3VeoOTLz2eROtOH6lPYJeyf65ymw"
};
