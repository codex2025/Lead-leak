// WordPress sends the owner here with the connection key after the # sign, which browsers never send
// to a server. Hand it to the report tab, wipe it from the address bar, and keep nothing.
const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const message = { llk: params.get('llk'), state: params.get('state'), site: params.get('site') };
const status = document.getElementById('status');

if (!message.llk || !message.state || !('BroadcastChannel' in window)) {
  status.textContent = 'Nothing to connect. Start from the Connect button in your LeadLeak report.';
} else {
  const channel = new BroadcastChannel('leadleak-connect');
  let answered = false;
  channel.onmessage = ({ data }) => {
    if (!data?.ok || data.state !== message.state) return;
    answered = true;
    status.textContent = 'Connected. Close this tab and go back to your report.';
    window.close();
  };
  channel.postMessage(message);
  setTimeout(() => {
    if (!answered) status.textContent = 'Your report tab did not answer. Keep it open and press Connect through WordPress again, or paste the key from Settings → LeadLeak.';
  }, 4000);
}
