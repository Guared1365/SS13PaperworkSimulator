'use strict';
(function ($, window, document) {
  var DRAFT_KEY = 'ss13-paperwork-studio-draft-v2';
  var TEMPLATE_KEY = 'ss13-paperwork-studio-templates-v1';
  var TEMPLATE_CATEGORIES_KEY = 'ss13-paperwork-studio-template-categories-v1';
  var SETTINGS_KEY = 'ss13-paperwork-studio-settings-v1';
  var $input, mode = 'pencode', editingTemplateId = null, editingTemplateMode = 'pencode', builtins = {};
  // Unified toolbar insertion: Pencode tags use the same cursor-aware path.
  function insertAtCursor(openTag, closeTag) {
    var el = $input && $input[0];
    if (!el) return;
    var start = el.selectionStart || 0, end = el.selectionEnd || 0;
    var value = $input.val() || '', selected = value.slice(start, end);
    var closing = closeTag || '';
    var insertion = openTag + selected + closing;
    $input.val(value.slice(0, start) + insertion + value.slice(end)).trigger('input');
    el.focus();
    var caretStart = start + openTag.length;
    var caretEnd = caretStart + selected.length;
    if (selected.length) el.setSelectionRange(caretStart, caretEnd);
    else el.setSelectionRange(caretStart, caretStart);
  }
  window.addBlock = function (type) {
    if (mode === 'html') {
      var htmlTags = {
        b:['<strong>','</strong>'], i:['<em>','</em>'], u:['<u>','</u>'],
        center:['<div style="text-align:center">','</div>'],
        list:['<ul><li>','</li></ul>'], table:['<table border="1"><tr><td>','</td></tr></table>'],
        sign:['<span class="signature">','</span>'], large:['<span style="font-size:1.2em">','</span>'],
        small:['<small>','</small>'], time:['<time>','</time>'], date:['<time datetime="">','</time>']
      };
      if (htmlTags[type]) insertAtCursor(htmlTags[type][0], htmlTags[type][1]);
      return;
    }
    var tags = {
      b:['[b]','[/b]'], i:['[i]','[/i]'], u:['[u]','[/u]'],
      center:['[center]','[/center]'], list:['[list][*]','[/list]'],
      table:['[table][row][cell]','[/table]'], time:['[time]',''],
      date:['[date]',''], sign:['[sign]',''], large:['[large]','[/large]'],
      small:['[small]','[/small]']
    };
    if (type === 'field') { insertAtCursor('[field]',''); return; }
    if (tags[type]) insertAtCursor(tags[type][0], tags[type][1]);
  };
  window.addField = function () { window.addBlock('field'); };

  function safeRead(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  }
  function safeWrite(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
    });
  }
  function status(value) { $('#save-status').text(value); }
  function updateStats() {
    var value = $input.val() || '';
    $('#source-stats').text(value.length + ' CHARACTERS · ' + (value ? value.split(/\r\n|\r|\n/).length : 0) + ' LINES');
  }

  // HTML mode deliberately renders a safe subset of HTML: scripts, embedded documents,
  // event handlers and javascript: URLs are removed before insertion into the preview.
  function sanitizeHTML(source) {
    var parser = new DOMParser();
    var parsed = parser.parseFromString(String(source || ''), 'text/html');
    var forbidden = parsed.querySelectorAll('script, iframe, frame, frameset, object, embed, applet, base, meta[http-equiv], link[rel=import]');
    Array.prototype.forEach.call(forbidden, function (node) { node.remove(); });
    Array.prototype.forEach.call(parsed.body.querySelectorAll('*'), function (node) {
      Array.prototype.slice.call(node.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase(), value = attr.value.trim().toLowerCase();
        if (name.indexOf('on') === 0 || name === 'srcdoc' || name === 'formaction' ||
            ((name === 'href' || name === 'src' || name === 'xlink:href') && value.indexOf('javascript:') === 0)) {
          node.removeAttribute(attr.name);
        }
      });
    });
    return parsed.body.innerHTML;
  }

  // Override the legacy renderer entry point so toolbar operations and the preview
  // consistently respect the selected source language.
  window.run = function () {
    var source = $input.val() || '';
    $('#output').html(mode === 'html' ? sanitizeHTML(source) : processText(source));
    $('#output span.sig').css({'font-family':'Georgia, "Times New Roman", serif','font-style':'italic','font-weight':'600','letter-spacing':'.2px','text-decoration':'underline','text-decoration-style':'solid','text-underline-offset':'3px'});
    updateFields();
    applyPenSettings();
  };

  function getPenSettings() {
    var s = safeRead(SETTINGS_KEY, {});
    var style = s.penStyle || 'pen';
    var color = s.penColor;
    var preset = {
      pen: {family:'Verdana, sans-serif', weight:'400', style:'normal', color:'#20252a'},
      fountain: {family:'Segoe Script, cursive', weight:'400', style:'normal', color:'#1c1713'},
      crayon: {family:'Comic Sans MS, cursive', weight:'700', style:'normal', color:'#20252a'},
      pencil: {family:'Segoe Script, cursive', weight:'400', style:'italic', color:'#777777'},
      marker: {family:'Arial, sans-serif', weight:'800', style:'normal', color:'#20252a'}
    };
    var result = preset[style] || preset.pen;
    if (color === '__invisible__') result.color = 'transparent';
    else if (color && color !== '__default__') result.color = color;
    return result;
  }

  function updateFields() {
    var settings = safeRead(SETTINGS_KEY, {});
    var hasPen = settings.hasPen !== false;
    var $fields = $('#output .paper_field');
    $fields.each(function () {
      var content = '';
      if (settings.filled) content += '<span class="sample-text">Lorem ipsum dolor sit amet</span>';
      if (hasPen) content += '<span class="write-prompt" title="Players in-game can click this field to write on the paper">write</span>';
      $(this).html(content);
    });
    // Keep the legacy trailing writing prompt inline; block display caused it
    // to jump to a new line after the last text node.
    $('#output .output-end').html(hasPen ? '<span class="write-prompt output-write" title="Writing area">write</span>' : '');
    if (typeof window.checkFieldCount === 'function') window.checkFieldCount();
    applyPenSettings();
    if ($.fn.tooltip) {
      $('#output .write-prompt').each(function () {
        if (!$(this).data('ui-tooltip')) $(this).tooltip({track:true});
      });
    }
  }  window.updateFields = updateFields;

  function applyPenSettings() {
    var p = getPenSettings();
    // Match the original simulator: pen style and ink colour affect the
    // rendered paper, not merely the placeholder label.
    $('#output, #output *').not('span.sig').css({
      'font-family': p.family,
      'font-weight': p.weight,
      'font-style': p.style,
      'color': p.color
    });
    // [sign] is a semantic signature marker, not ordinary handwriting: preserve
    // its distinct italic serif treatment regardless of selected pen preset.
    $('#output span.sig').css({
      'font-family':'Georgia, "Times New Roman", serif',
      'font-style':'italic',
      'font-weight':'600',
      'letter-spacing':'.2px',
      'text-decoration':'underline',
      'text-underline-offset':'3px'
    });
    $('#output .write-prompt').css({
      'display':'inline',
      'white-space':'nowrap',
      'text-decoration':'underline',
      'cursor':'not-allowed'
    });
  }
    function applyTheme(theme) {
    $('body').removeClass('dark-theme solarized-theme light-theme').addClass(theme === 'station' ? '' : theme);
    $('body').attr('data-studio-theme', theme || 'station');
  }
  function applySettings() {
    var s = safeRead(SETTINGS_KEY, {});
    $('#pen-checkbox').prop('checked', s.hasPen !== false);
    $('#filled-checkbox').prop('checked', !!s.filled);
    $('#pen-style-select').val(s.penStyle || 'pen');
    $('#pen-color-select').val(s.penColor || '__default__');
    $('#theme-select').val(s.theme || 'station');
    applyTheme(s.theme || 'station');
    updateFields();
    applyPenSettings();
  }
  function saveSettings() {
    var s = {
      hasPen: $('#pen-checkbox').is(':checked'),
      filled: $('#filled-checkbox').is(':checked'),
      penStyle: $('#pen-style-select').val() || 'pen',
      penColor: $('#pen-color-select').val() || '__default__',
      theme: $('#theme-select').val()
    };
    safeWrite(SETTINGS_KEY, s);
    applyTheme(s.theme);
    updateFields();
    applyPenSettings();
  }

  function getCustomTemplates() { return safeRead(TEMPLATE_KEY, []); }
  function getTemplateCategories() {
    var stored = safeRead(TEMPLATE_CATEGORIES_KEY, []);
    var names = Array.isArray(stored) ? stored : [];
    getCustomTemplates().forEach(function (item) {
      if (item.category && names.indexOf(item.category) < 0) names.push(item.category);
    });
    return names;
  }
  function refreshCategorySelect(selected) {
    var $select = $('#template-category-select').empty();
    $('<option>').val('').text('Uncategorized').appendTo($select);
    getTemplateCategories().sort(function(a,b){return a.localeCompare(b);}).forEach(function(name) {
      $('<option>').val(name).text(name).appendTo($select);
    });
    $select.val(selected || '');
  }
  function createTemplateCategory() {
    var name = window.prompt('Name the new template category:');
    if (name === null) return;
    name = name.trim();
    if (!name) { window.alert('Category name cannot be empty.'); return; }
    var categories = safeRead(TEMPLATE_CATEGORIES_KEY, []);
    if (!Array.isArray(categories)) categories = [];
    if (categories.some(function(x){return x.toLowerCase() === name.toLowerCase();})) {
      window.alert('A category with this name already exists.');
      refreshCategorySelect(name); return;
    }
    categories.push(name);
    if (!safeWrite(TEMPLATE_CATEGORIES_KEY, categories)) {
      window.alert('Could not save categories in this browser.'); return;
    }
    refreshCategorySelect(name);
    renderTemplateList();
    status('TEMPLATE CATEGORY CREATED');
  }
  function renderTemplateList() {
    var $list = $('#template').empty();
    function appendNode(name, value, parent) {
      var $li = $('<li>');
      if (typeof value === 'string') {
        var $item = $('<button type="button" class="template-item">').text(name);
        $item.on('click', function () {
          $.get('./templates/' + value, function (data) {
            $input.val(data).trigger('input');
            $('#editor-mode').val('pencode').trigger('change');
            window.run(); closeTemplateList(); status('TEMPLATE LOADED');
          }, 'text').fail(function () { status('TEMPLATE COULD NOT BE LOADED'); });
        });
        $li.append($item);
      } else if (value && typeof value === 'object') {
        var $group = $('<button type="button" class="template-group">').text(name + '  ▸');
        var $children = $('<ul class="template-sublist">').hide();
        Object.keys(value).forEach(function (key) { appendNode(key, value[key], $children); });
        $group.on('click', function () { $children.toggle(); });
        $li.append($group, $children);
      }
      parent.append($li);
    }
    Object.keys(builtins).forEach(function (key) { appendNode(key, builtins[key], $list); });

    var custom = getCustomTemplates();
    var categories = getTemplateCategories();
    var groups = {};
    custom.forEach(function(item) {
      var category = item.category || '';
      if (!groups[category]) groups[category] = [];
      groups[category].push(item);
    });
    categories.forEach(function(category) {
      if (!groups[category]) groups[category] = [];
    });
    Object.keys(groups).sort(function(a,b) {
      if (!a) return 1; if (!b) return -1; return a.localeCompare(b);
    }).forEach(function(category) {
      var items = groups[category];
      var $groupLi = $('<li class="custom-template-group">');
      var $heading = $('<button type="button" class="template-group custom-category-toggle">')
        .text((category || 'UNCATEGORIZED') + ' (' + items.length + ')  ▸');
      var $customList = $('<ul class="template-sublist">').hide();
      items.forEach(function(item) {
        var $li = $('<li class="custom-template-row">');
        var $open = $('<button type="button" class="template-item">').text(item.name);
        $open.on('click', function() {
          $input.val(item.content).trigger('input');
          $('#editor-mode').val(item.mode || 'pencode').trigger('change');
          window.run(); closeTemplateList(); status('PERSONAL TEMPLATE LOADED');
        });
        var $edit = $('<button type="button" class="template-edit" title="Edit template"><i class="fas fa-pen"></i></button>');
        $edit.on('click', function(e) { e.stopPropagation(); openTemplateEditor(item.id); });
        $li.append($open, $edit); $customList.append($li);
      });
      $heading.on('click', function() { $customList.toggle(); });
      $groupLi.append($heading, $customList); $list.append($groupLi);
    });
  }
  function openTemplateList() {
    var $list = $('#template');
    if (!$list.children().length) renderTemplateList();
    $list.toggleClass('is-open');
    $('#load').attr('aria-expanded', $list.hasClass('is-open'));
  }
  function closeTemplateList() {
    $('#template').removeClass('is-open');
    $('#load').attr('aria-expanded', 'false');
  }

  function openTemplateEditor(id) {
    editingTemplateId = id || null;
    var item = id ? getCustomTemplates().filter(function(x) { return x.id === id; })[0] : null;
    editingTemplateMode = item && item.mode ? item.mode : mode;
    $('#template-name').val(item ? item.name : '');
    $('#template-content').val(item ? item.content : ($input.val() || ''));
    refreshCategorySelect(item ? item.category : '');
    $('#template-delete').toggle(!!item);
    $('#template-dialog').dialog('open');
  }
  function saveTemplate() {
    var name = $('#template-name').val().trim();
    if (!name) { window.alert('Enter a template name.'); return; }
    var list = getCustomTemplates();
    var item = {
      id: editingTemplateId || ('tpl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)),
      name: name,
      content: $('#template-content').val(),
      mode: editingTemplateMode || mode,
      category: $('#template-category-select').val() || ''
    };
    var index = list.findIndex(function(x) { return x.id === editingTemplateId; });
    if (index >= 0) list[index] = item; else list.push(item);
    if (!safeWrite(TEMPLATE_KEY, list)) { window.alert('Could not save templates. Browser storage may be full or disabled.'); return; }
    $('#template-dialog').dialog('close'); renderTemplateList(); status('PERSONAL TEMPLATE SAVED');
  }
  function deleteTemplate() {
    if (!editingTemplateId || !window.confirm('Delete this personal template?')) return;
    var list = getCustomTemplates().filter(function(x) { return x.id !== editingTemplateId; });
    safeWrite(TEMPLATE_KEY, list);
    $('#template-dialog').dialog('close'); renderTemplateList(); status('TEMPLATE DELETED');
  }
  // Used by the legacy pen.js startup hash loader. Keep it local and safe.
  window.loadFile = function (filename) {
    if (!filename) return;
    $.get('./templates/' + filename, function (data) {
      $input.val(data).trigger('input'); window.run();
    }, 'text');
  };

  $(function () {
    $input = $('#input');
    $('#settings-dialog, #template-dialog, #credits-dialog').dialog({autoOpen:false, width:460, modal:true});
    $('#settings-btn').on('click', function () { $('#settings-dialog').dialog('open'); });
    $('#load').on('click', function (e) { e.preventDefault(); openTemplateList(); });
    $('#manage-templates').on('click', function () { openTemplateEditor(null); });
    $('#template-save').on('click', saveTemplate);
    $('#template-add-category').on('click', createTemplateCategory);
    $('#template-cancel').on('click', function () { $('#template-dialog').dialog('close'); });
    $('#template-delete').on('click', deleteTemplate);
    $('#input').on('click', closeTemplateList);
    $(document).on('keydown', function (e) { if (e.key === 'Escape') closeTemplateList(); });

    $('#editor-mode').on('change', function () {
      mode = $(this).val();
      $('.mode-chip, .mode-select').attr('data-mode', mode).toggleClass('html-mode', mode === 'html');
      $('#input').attr('placeholder', mode === 'html' ? 'Write HTML markup here...' : 'Start writing your station paperwork...');
      $('.tool-button').prop('disabled', mode === 'html');
      window.run();
    });
    $('#pen-checkbox, #filled-checkbox, #pen-style-select, #pen-color-select, #theme-select')
      .on('change', saveSettings);

    $('#open-file').on('click', function () { $('#file-picker').trigger('click'); });
    $('#file-picker').on('change', function (event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e) { $input.val(e.target.result).trigger('input'); window.run(); status('FILE LOADED'); };
      reader.readAsText(file); $(this).val('');
    });
    $('#clear-document').on('click', function () {
      if (window.confirm('Clear the current document?')) { $input.val('').trigger('input'); window.run(); }
    });
    $('#copy-source').on('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText($input.val()).then(function () { status('SOURCE COPIED'); });
      } else {
        $input[0].select(); document.execCommand('copy'); status('SOURCE COPIED');
      }
    });
    $('#save').off('click').on('click', function () {
      var blob = new Blob([$input.val()], {type:'text/plain;charset=utf-8'});
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = mode === 'html' ? 'document.html' : 'pencode.txt';
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    });
    $('#credits-btn').on('click', function () { $('#credits-dialog').dialog('open'); });

    $input.on('input change', function () {
      updateStats(); status('UNSAVED CHANGES');
      clearTimeout(window.paperworkSaveTimer);
      window.paperworkSaveTimer = setTimeout(function () {
        if (safeWrite(DRAFT_KEY, {text:$input.val(), mode:mode})) status('DRAFT SAVED LOCALLY');
        else status('LOCAL SAVE UNAVAILABLE');
      }, 400);
      window.run();
    });
    var draft = safeRead(DRAFT_KEY, null);
    if (draft && !$input.val()) {
      $input.val(typeof draft === 'string' ? draft : draft.text || '');
      mode = typeof draft === 'object' && draft.mode === 'html' ? 'html' : 'pencode';
      $('#editor-mode').val(mode);
    }
    $.getJSON('./templates/index.json').done(function (data) {
      builtins = data || {}; renderTemplateList();
    }).fail(function () { status('TEMPLATE INDEX UNAVAILABLE'); renderTemplateList(); });
    applySettings(); updateStats(); window.run();
  });
})(jQuery, window, document);
