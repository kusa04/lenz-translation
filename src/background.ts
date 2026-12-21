// ツールバーのボタンを押したタブにだけ content script を入れる。
// 全ページに常駐させないので、求める権限は activeTab と scripting だけで済む。
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"],
  });
});
