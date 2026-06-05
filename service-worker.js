// Простой сервис-воркер для блокировки браузера
let isLocked = false;
let popupWindow = null;
let passwordHash = null;

// Получаем сохранённый пароль при запуске
chrome.storage.local.get(['password']).then((result) => {
  if (result.password) {
    passwordHash = result.password;
  }
});

// Функция блокировки браузера
async function lockBrowser() {
  if (isLocked) return;
  
  isLocked = true;
  
  // Создаем окно блокировки
  popupWindow = await chrome.windows.create({
    url: chrome.runtime.getURL('lock.html'),
    type: 'popup',
    width: 400,
    height: 300
  });

  // Скрываем другие окна
  const windows = await chrome.windows.getAll({ populate: true });
  for (const win of windows) {
    if (win.id !== popupWindow.id && win.type === 'normal') {
      // Скрываем вкладки в других окнах, перемещая их
      if (win.tabs && win.tabs.length > 0) {
        // Сохраняем вкладки для восстановления после разблокировки
        chrome.storage.session.set({ 
          hiddenTabs: win.tabs.filter(tab => !tab.url.includes('chrome://')) 
        });
      }
    }
  }
}

// Функция разблокировки
async function unlockBrowser(inputPassword) {
  if (!passwordHash) return false;
  
  // Простое сравнение - в реальном приложении используйте хеширование
  const inputHash = await sha256(inputPassword);
  
  if (inputHash === passwordHash) {
    isLocked = false;
    if (popupWindow) {
      chrome.windows.remove(popupWindow.id);
      popupWindow = null;
    }
    return true;
  }
  return false;
}

// Простая функция хеширования
async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Обработка сообщений от popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'lock') {
    lockBrowser();
    sendResponse({ success: true });
  } else if (request.action === 'unlock') {
    unlockBrowser(request.password).then(success => {
      sendResponse({ success });
    });
    return true; // Для асинхронного ответа
  } else if (request.action === 'setPassword') {
    sha256(request.password).then(hash => {
      chrome.storage.local.set({ password: hash });
      passwordHash = hash;
      sendResponse({ success: true });
    });
    return true; // Для асинхронного ответа
  } else if (request.action === 'getStatus') {
    sendResponse({ locked: isLocked });
  }
  return false;
});

// Обработка команды горячих клавиш
chrome.commands.onCommand.addListener((command) => {
  if (command === 'lock_browser_now_fixed') {
    lockBrowser();
  }
});

// Обработка контекстного меню
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'lock_browser',
    title: 'Lock Browser',
    contexts: ['all']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'lock_browser') {
    lockBrowser();
  }
});