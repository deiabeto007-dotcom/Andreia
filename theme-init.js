// Aplica o tema salvo antes da primeira pintura (evita "piscar" de tema).
try {
  var s = JSON.parse(localStorage.getItem('faisca.settings') || '{}');
  if (s.theme === 'light' || s.theme === 'dark') document.documentElement.dataset.theme = s.theme;
} catch (e) { /* armazenamento indisponível */ }
