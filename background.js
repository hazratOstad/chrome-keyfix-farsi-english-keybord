// background.js
// نسخه: 1.2
// توضیح: منوی راست‌کلیک با یک شکلک؛ وقتی کلیک شد، اسکریپت در تب فعال اجرا می‌شود.
// اسکریپت اجراشده فقط در فیلدهای قابل تایپ (input, textarea, contenteditable) جایگزینی انجام می‌دهد.

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "auto-convert",
    title: "🔁 تبدیل خودکار چیدمان",
    contexts: ["selection"]
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !info.selectionText) return;
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (selectedText) => {
      // نگاشت انگلیسی -> فارسی (صفحه‌کلید استاندارد)
      const latinToPers = {
        "q":"ض","w":"ص","e":"ث","r":"ق","t":"ف","y":"غ","u":"ع","i":"ه","o":"خ","p":"ح",
        "a":"ش","s":"س","d":"ی","f":"ب","g":"ل","h":"ا","j":"ت","k":"ن","l":"م",";":"ک","'":"گ",
        "z":"ظ","x":"ط","c":"ز","v":"ر","b":"ذ","n":"د","m":"پ",",":"و",".":".","/":"؟"," ":" "
      };
      // حروف بزرگ
      Object.keys(latinToPers).forEach(k => {
        if (k.match(/[a-z]/)) latinToPers[k.toUpperCase()] = latinToPers[k].toUpperCase();
      });
      // معکوس نگاشت فارسی -> انگلیسی
      const persToLatin = {};
      Object.entries(latinToPers).forEach(([k,v]) => { if (!persToLatin[v]) persToLatin[v] = k; });

      function detectScript(text) {
        let pers=0, lat=0;
        for (const ch of text) {
          const code = ch.charCodeAt(0);
          if ((code>=0x0600 && code<=0x06FF) || (code>=0x0750 && code<=0x077F) || (code>=0xFB50 && code<=0xFDFF) || (code>=0xFE70 && code<=0xFEFF)) pers++;
          else if ((code>=65 && code<=90) || (code>=97 && code<=122)) lat++;
        }
        return {pers, lat};
      }

      function convertByMap(text, map) {
        let out = "";
        for (const ch of text) out += (map[ch] !== undefined ? map[ch] : ch);
        return out;
      }

      function isEditableElement(el) {
        if (!el) return false;
        const tag = el.tagName;
        if (!tag) return false;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
        if (el.isContentEditable) return true;
        return false;
      }

      function findEditableAncestor(node) {
        while (node) {
          if (node.nodeType === 1 && isEditableElement(node)) return node;
          node = node.parentElement;
        }
        return null;
      }

      function replaceInInput(el, start, end, newText) {
        try {
          if (typeof el.setRangeText === 'function') {
            el.setRangeText(newText, start, end, 'end'); // caret بعد از متن جدید
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.focus();
            return true;
          } else {
            const val = el.value;
            el.value = val.slice(0, start) + newText + val.slice(end);
            const pos = start + newText.length;
            el.setSelectionRange(pos, pos);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.focus();
            return true;
          }
        } catch (e) {
          return false;
        }
      }

      function replaceInContentEditable(el, range, newText) {
        try {
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          // تلاش با execCommand برای حفظ undo
          const success = document.execCommand('insertText', false, newText);
          if (!success) {
            range.deleteContents();
            const tn = document.createTextNode(newText);
            range.insertNode(tn);
            sel.removeAllRanges();
            const newRange = document.createRange();
            newRange.setStartAfter(tn);
            newRange.collapse(true);
            sel.addRange(newRange);
          }
          el.dispatchEvent(new InputEvent('input', { bubbles: true }));
          el.focus();
          return true;
        } catch (e) {
          return false;
        }
      }

      // شروع: بررسی انتخاب
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        alert("هیچ متنی انتخاب نشده یا انتخاب قابل دسترسی نیست.");
        return;
      }
      const range = sel.getRangeAt(0);
      const startNode = range.startContainer;
      const endNode = range.endContainer;

      // پیدا کردن ancestor قابل ویرایش
      const editableStart = findEditableAncestor(startNode.nodeType === 3 ? startNode.parentElement : startNode);
      const editableEnd = findEditableAncestor(endNode.nodeType === 3 ? endNode.parentElement : endNode);

      let targetEditable = null;
      if (editableStart && editableStart === editableEnd) {
        targetEditable = editableStart;
      } else {
        const ae = document.activeElement;
        if (isEditableElement(ae)) targetEditable = ae;
      }

      if (!targetEditable) {
        alert("این اکستنشن فقط روی فیلدهای قابل تایپ (input, textarea یا contenteditable) کار می‌کند.");
        return;
      }

      // اگر input یا textarea
      if (targetEditable.tagName === 'INPUT' || targetEditable.tagName === 'TEXTAREA') {
        const el = targetEditable;
        const start = el.selectionStart;
        const end = el.selectionEnd;
        if (start == null || end == null) {
          alert("قابلیت خواندن انتخاب در این فیلد پشتیبانی نمی‌شود.");
          return;
        }
        const currentSelected = el.value.slice(start, end);
        const selText = (selectedText && selectedText === currentSelected) ? selectedText : currentSelected;
        if (!selText) {
          alert("هیچ متنی در فیلد انتخاب نشده.");
          return;
        }
        const det = detectScript(selText);
        const newText = (det.lat > det.pers) ? convertByMap(selText, latinToPers) : convertByMap(selText, persToLatin);
        if (newText === selText) return;
        const ok = replaceInInput(el, start, end, newText);
        if (!ok) alert("جایگزینی در این فیلد انجام نشد.");
        return;
      }

      // اگر contenteditable
      if (targetEditable.isContentEditable) {
        // محافظت: اگر selection شامل تصویر یا iframe باشد، رد کن
        const selText = range.toString();
        if (!selText) {
          alert("هیچ متنی در این بخش انتخاب نشده.");
          return;
        }
        // بررسی ساده برای وجود عناصر غیرمتنی در محدوده
        const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: function(node) {
            try {
              if (node.nodeType === 1) {
                const tag = node.tagName;
                if (tag === 'IMG' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'VIDEO') return NodeFilter.FILTER_REJECT;
              }
            } catch(e) {}
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        // اگر walker هیچ مشکلی نشان نداد، ادامه بده
        const det = detectScript(selText);
        const newText = (det.lat > det.pers) ? convertByMap(selText, latinToPers) : convertByMap(selText, persToLatin);
        if (newText === selText) return;
        const ok = replaceInContentEditable(targetEditable, range, newText);
        if (!ok) alert("جایگزینی در این بخش انجام نشد.");
        return;
      }

      alert("قابلیت تبدیل فقط در input, textarea یا عناصر قابل ویرایش پشتیبانی می‌شود.");
    },
    args: [info.selectionText]
  });
});
