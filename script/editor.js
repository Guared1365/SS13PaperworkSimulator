'use strict';
$(function () {
  var storageKey = 'ss13-paperwork-studio-draft';
  var $input = $('#input');
  var saveTimer;
  function updateStats() {
    var value = $input.val() || '';
    $('#source-stats').text(value.length + ' CHARACTERS · ' + (value ? value.split(/\r\n|\r|\n/).length : 0) + ' LINES');
  }
  window.addField = function () {
    var el = $input[0], start = el.selectionStart, end = el.selectionEnd, value = $input.val();
    $input.val(value.slice(0, start) + '[field]' + value.slice(end)).trigger('input');
    el.focus(); el.setSelectionRange(start + 7, start + 7); run();
  };
  function setStatus(message) { $('#save-status').text(message); }
  $input.on('input change', function () {
    updateStats();
    setStatus('UNSAVED CHANGES');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(storageKey, $input.val()); setStatus('DRAFT SAVED LOCALLY'); }
      catch (e) { setStatus('LOCAL SAVE UNAVAILABLE'); }
    }, 500);
  });
  updateStats();
  try {
    var draft = localStorage.getItem(storageKey);
    if (draft && !$input.val()) { $input.val(draft); run(); updateStats(); setStatus('RESTORED LOCAL DRAFT'); }
  } catch (e) { setStatus('LOCAL WORKSPACE'); }

  $('#open-file').on('click', function () { $('#file-picker').trigger('click'); });
  $('#file-picker').on('change', function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) { return; }
    var reader = new FileReader();
    reader.onload = function (e) { $input.val(e.target.result).trigger('input'); run(); setStatus('FILE LOADED'); };
    reader.readAsText(file);
    $(this).val('');
  });
  $('#clear-document').on('click', function () {
    if (window.confirm('Clear the current document?')) { $input.val('').trigger('input'); run(); }
  });
  $('#copy-source').on('click', function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText($input.val()).then(function () { setStatus('SOURCE COPIED'); });
    } else {
      $input[0].select();
      document.execCommand('copy');
      setStatus('SOURCE COPIED');
    }
  });
  $('#credits-btn').on('click', function () { $('#credits-dialog').dialog('open'); });
});
