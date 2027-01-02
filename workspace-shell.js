(function () {
  'use strict';

  var body = document.body;
  if (!body || !body.hasAttribute('data-portal')) return;

  var rawRole = String(body.getAttribute('data-portal') || '').toUpperCase();
  // Legacy LEAGUE_ADMIN pages are mapped to the single Super Admin authority.
  var role = rawRole === 'LEAGUE_ADMIN' ? 'SUPER_ADMIN' : rawRole;
  var isLeagueAdmin = rawRole === 'LEAGUE_ADMIN';
  var isDeveloper = role === 'DEVELOPER';
  var workspace = document.getElementById(isLeagueAdmin ? 'laApp' : 'portalArea');
  if (!workspace) return;

  var navId = 'slfaWorkspaceNavigation';
  var lastSignature = '';
  var textLabels = {
    en: {
      navigation: 'My work', hint: 'Your role-based task centre', current: 'Viewing',
      workIntro: 'Choose a task to continue. Each card opens the existing workspace section.',
      roleSuffix: 'workspace', taskAreas: 'task areas', startHere: 'START HERE', openTask: 'Open section',
      search: 'Find a task', searchPlaceholder: 'Try “schedule game”, “invite staff” or “player transfer”…',
      search: 'Search this workspace', searchPlaceholder: 'Search sections, tasks or tools…',
      noResults: 'No matching sections. Try a shorter search.',
      resultOne: '1 section found', resultMany: 'sections found', shortcut: 'Press Ctrl+K or / to search',
      dashboard: 'Dashboard', competition: 'Competition', match: 'Match operations',
      people: 'People and access', media: 'Media and content',
      governance: 'Governance and reports', other: 'Additional tools',
      backToDashboard: 'Back to League Centre'
    },
    fr: {
      navigation: 'Mon travail', hint: 'Votre espace de tâches', current: 'Affichage',
      workIntro: 'Choisissez une tâche. Chaque carte ouvre la rubrique existante.',
      roleSuffix: 'espace', taskAreas: 'zones de travail', startHere: 'COMMENCER ICI', openTask: 'Ouvrir',
      search: 'Trouver une tâche', searchPlaceholder: 'Rechercher une tâche ou un outil…',
      search: 'Rechercher dans cet espace', searchPlaceholder: 'Rechercher une rubrique ou un outil…',
      noResults: 'Aucune rubrique correspondante. Essayez une recherche plus courte.',
      resultOne: '1 rubrique trouvée', resultMany: 'rubriques trouvées', shortcut: 'Ctrl+K ou / pour rechercher',
      dashboard: 'Tableau de bord', competition: 'Compétitions', match: 'Opérations de match',
      people: 'Personnes et accès', media: 'Médias et contenu',
      governance: 'Gouvernance et rapports', other: 'Autres outils',
      backToDashboard: 'Retour au centre des compétitions'
    },
    kri: {
      navigation: 'Mi wok dɛn', hint: 'Yu wok ples', current: 'Yu de wok pan',
      workIntro: 'Chuz wan wok fɔ go pan. Ebri card go to di tool we don de.',
      roleSuffix: 'workspace', taskAreas: 'wok seka dɛn', startHere: 'BIGIN YA', openTask: 'Opɛn',
      search: 'Fayn wan wok', searchPlaceholder: 'Fayn wok or tul…',
      search: 'Find somtin insay dis workspace', searchPlaceholder: 'Find section or tool…',
      noResults: 'Nɔ seka fayn. Try small search.',
      resultOne: 'Wan seka fayn', resultMany: 'seka fayn', shortcut: 'Press Ctrl+K or / fɔ fayn',
      dashboard: 'Dashbɔd', competition: 'Kɔmpitishɔn', match: 'Mach dɛn',
      people: 'Pipul ɛn aksɛs', media: 'Media ɛn kɔntɛnt',
      governance: 'Gɔvɛnans ɛn ripɔt dɛn', other: 'Oda tul dɛn',
      backToDashboard: 'Go bak to League Centre'
    },
    ar: {
      navigation: 'مهامي', hint: 'مساحة المهام الخاصة بدورك', current: 'القسم الحالي',
      workIntro: 'اختر مهمة للمتابعة. تفتح كل بطاقة القسم الحالي المرتبط بها.',
      roleSuffix: 'مساحة العمل', taskAreas: 'مجالات العمل', startHere: 'ابدأ هنا', openTask: 'فتح القسم',
      search: 'ابحث عن مهمة', searchPlaceholder: 'ابحث عن مهمة أو أداة…',
      search: 'ابحث داخل مساحة العمل', searchPlaceholder: 'ابحث عن الأقسام أو الأدوات…',
      noResults: 'لا توجد أقسام مطابقة. جرّب كلمات أقصر.',
      resultOne: 'تم العثور على قسم واحد', resultMany: 'أقسام تم العثور عليها', shortcut: 'اضغط Ctrl+K أو / للبحث',
      dashboard: 'لوحة التحكم', competition: 'المسابقات', match: 'عمليات المباريات',
      people: 'الأشخاص والصلاحيات', media: 'الإعلام والمحتوى',
      governance: 'الحوكمة والتقارير', other: 'أدوات إضافية',
      backToDashboard: 'العودة إلى مركز الدوري'
    }
  };

  function currentLabels() {
    var lang = 'en';
    try { lang = localStorage.getItem('slfa_lang') || 'en'; } catch (e) {}
    return textLabels[lang] || textLabels.en;
  }

  function slug(value) {
    return String(value || '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'section';
  }

  var initialLabels = currentLabels();
  if (!document.querySelector('.portal-head .back')) {
    var homeLink = document.createElement('a');
    homeLink.className = 'slfa-dashboard-return';
    homeLink.href = 'index.html';
    homeLink.textContent = '← ' + initialLabels.backToDashboard;
    homeLink.setAttribute('aria-label', initialLabels.backToDashboard);
    homeLink.setAttribute('title', initialLabels.backToDashboard);
    document.body.appendChild(homeLink);
  }

  function categoryFor(title) {
    var value = String(title || '').toLowerCase();
    if (/command centre|overview|dashboard|at a glance/.test(value)) return 'dashboard';
    if (/competition|league|season|division|promotion|relegation|cup|rule|standings|historical table|club movement/.test(value)) return 'competition';
    if (/match|fixture|referee|commissioner|team sheet|live result|official appointment|data operator/.test(value)) return 'match';
    if (/club|player|squad|team registration|team information|staff|account|role|invitation|user management/.test(value)) return 'people';
    if (/media|news|publication|content|announcement|press|photo/.test(value)) return 'media';
    if (/integrity|audit|report|download|export|disciplin|case|privacy|security|account data|system activity/.test(value)) return 'governance';
    return 'other';
  }

  function roleTitle() {
    var names = {
      DEVELOPER: 'Technical Director',
      SUPER_ADMIN: 'Super Admin / League Administrator',
      REFEREE: 'Referee / Match Commissioner',
      MATCH_DATA_OPERATOR: 'Match Data Operator',
      TEAM_OFFICIAL: 'Team Official',
      MEDIA_OFFICER: 'Media Officer',
      DISCIPLINARY_OFFICER: 'Disciplinary Officer'
    };
    return names[role] || 'Staff';
  }

  function priorityPatterns() {
    var patterns = {
      DEVELOPER: [/platform overview/i, /production reliability|security/i, /whole application/i, /appoint the super admin/i, /super admin appointment/i, /audit trail/i],
      SUPER_ADMIN: [/super admin.*command centre|league authority command centre/i, /fixture planner/i, /match officials management/i, /club registration applications/i, /news awaiting approval/i, /pending invitations/i, /submitted team sheets/i, /match commissioner reports/i, /competition reports/i, /fixture scheduling/i, /scheduled fixtures/i, /match-day operations oversight/i, /disciplinary case referrals/i, /case register/i, /competition information/i, /league table and results/i],
      REFEREE: [/my matches/i, /events so far/i, /man of the match/i],
      TEAM_OFFICIAL: [/club workspace/i, /my team-sheet submissions/i, /bench staff and team officials/i],
      MATCH_DATA_OPERATOR: [/my appointed fixtures/i, /event timeline/i, /record a live event/i],
      MEDIA_OFFICER: [/football visibility studio/i, /professional match report/i, /my posts/i],
      DISCIPLINARY_OFFICER: [/suspensions/i, /record a decision/i, /recent decisions/i, /rules/i]
    };
    return patterns[role] || [];
  }

  function priorityFor(item) {
    var patterns = priorityPatterns();
    for (var i = 0; i < patterns.length; i++) if (patterns[i].test(item.label)) return i;
    return 100 + item.originalIndex;
  }

  function taskDescription(label) {
    var value = String(label || '').toLowerCase();
    if (/command centre|platform overview|dashboard|overview/.test(value)) return 'Check your workspace overview and identify the next operational priority.';
    if (/reliability|security/.test(value)) return 'Review platform health, security signals and service reliability.';
    if (/fixture planner|fixture scheduling|scheduled fixtures/.test(value)) return 'Create, review or update the published competition schedule.';
    if (/appointed fixtures|my matches|my appointments/.test(value)) return 'Open your assigned matches and review the details before match day.';
    if (/event timeline|events so far|record a live event/.test(value)) return 'Record, verify and follow match events using your assigned match.';
    if (/match.day operations|match officials|commissioner reports/.test(value)) return 'Review match-day submissions, appointments and official reports.';
    if (/team.sheet|team sheets|select players/.test(value)) return 'Prepare, submit or review the authorised team sheet.';
    if (/club registration|participating clubs|club workspace/.test(value)) return 'Review club details, registrations and required information.';
    if (/staff|invitation|account|role management|super admin appointment/.test(value)) return 'Manage authorised staff access and review invitation status.';
    if (/news|media|visibility|professional match report|my posts|publication/.test(value)) return 'Prepare, review or publish authorised football content.';
    if (/disciplin|suspension|record a decision|recent decisions|case register/.test(value)) return 'Review disciplinary matters and record decisions through the authorised workflow.';
    if (/audit|report|download|export/.test(value)) return 'Review official records and generate the reports available to your role.';
    if (/transfer|squad/.test(value)) return 'Review player movement requests and authorised squad updates.';
    if (/cup|bracket/.test(value)) return 'Manage the knockout competition structure and tie progression.';
    if (/rules|competition information|season|division/.test(value)) return 'Review competition information, rules and season settings.';
    if (/man of the match/.test(value)) return 'Submit or review the match award using the official match record.';
    if (/bench staff|team officials/.test(value)) return 'Maintain the authorised staff and bench details for your club.';
    return 'Open this area to review its records and available actions.';
  }

  function roleTaskOrder(items) {
    items.forEach(function (item, index) { item.originalIndex = index; item.priority = priorityFor(item); });
    items.sort(function (a, b) { return a.priority - b.priority || a.originalIndex - b.originalIndex; });
    return items;
  }

  function itemSearchText(item, categoryLabel) {
    var label = String(item.label || '').toLowerCase();
    var aliases = '';
    if (/fixture|match|kick.?off|team sheet|result/.test(label)) aliases += ' schedule scheduling fixture fixtures game games match matches score scores result results kickoff kick-off lineup line-up referee commissioner official ';
    if (/club|team|squad/.test(label)) aliases += ' club clubs team teams squad squads register registration application applications player players ';
    if (/player|transfer/.test(label)) aliases += ' player players squad squads transfer transfers registration register ';
    if (/referee|commissioner|appointment|official/.test(label)) aliases += ' referee referees match commissioner commissioners official officials assign assignment appointment appointments ';
    if (/media|news|publication|press|announcement/.test(label)) aliases += ' news story stories media photo photos video videos publication publications circular announcement announcements press release ';
    if (/disciplin|suspension|case|sanction/.test(label)) aliases += ' discipline disciplinary suspension suspensions ban bans card cards sanction sanctions case cases ';
    if (/staff|account|role|invitation|user management/.test(label)) aliases += ' staff user users account accounts role roles invite invitation invitations access permission permissions ';
    if (/audit|report|download|export|integrity/.test(label)) aliases += ' audit logs report reports download downloads export exports security integrity history records ';
    if (/competition|league|season|division|cup|standings|rule/.test(label)) aliases += ' competition competitions league leagues season seasons division divisions cup cups table standings rules regulation regulations ';
    if (/overview|dashboard|command centre/.test(label)) aliases += ' dashboard overview summary metrics statistics status home ';
    return (label + ' ' + taskDescription(item.label) + ' ' + String(categoryLabel || '').toLowerCase() + ' ' + aliases).replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function isHiddenSection(node) {
    var cursor = node;
    while (cursor && cursor !== workspace) {
      if (cursor.hasAttribute && (cursor.hasAttribute('hidden') || cursor.getAttribute('aria-hidden') === 'true')) return true;
      cursor = cursor.parentElement;
    }
    return false;
  }

  function collectItems() {
    var items = [];
    if (isDeveloper) {
      Array.prototype.forEach.call(workspace.querySelectorAll('details.dev-accordion'), function (node) {
        var summary = node.querySelector(':scope > summary');
        if (!summary || !summary.textContent.trim() || isHiddenSection(node)) return;
        items.push({ node: node, label: summary.textContent.trim(), kind: 'accordion' });
      });
      return items;
    }

    Array.prototype.forEach.call(workspace.querySelectorAll('h2'), function (node) {
      var label = node.textContent.trim();
      if (!label || node.closest('#' + navId) || node.closest('#signIn') || isHiddenSection(node)) return;
      items.push({ node: node, label: label, kind: 'heading' });
    });
    return items;
  }

  function ensureItemId(item, index) {
    if (item.node.id) return item.node.id;
    var base = 'slfa-workspace-' + slug(item.label);
    var candidate = base;
    var suffix = 2;
    while (document.getElementById(candidate) && document.getElementById(candidate) !== item.node) {
      candidate = base + '-' + suffix;
      suffix += 1;
    }
    item.node.id = candidate;
    if (item.kind === 'heading') item.node.setAttribute('tabindex', '-1');
    else item.node.setAttribute('tabindex', '-1');
    return candidate;
  }

  function insertNav(nav) {
    if (isLeagueAdmin) {
      var accountCard = workspace.querySelector('.la-card');
      if (accountCard && accountCard.parentNode === workspace) {
        workspace.insertBefore(nav, accountCard.nextSibling);
      } else {
        workspace.insertBefore(nav, workspace.firstChild);
      }
      return;
    }

    var signedIn = document.getElementById('signedIn');
    if (signedIn && signedIn.parentNode === workspace) {
      workspace.insertBefore(nav, signedIn);
      return;
    }
    var roleTools = document.getElementById('roleTools');
    if (roleTools && roleTools.parentNode) {
      roleTools.parentNode.insertBefore(nav, roleTools);
      return;
    }
    workspace.insertBefore(nav, workspace.firstChild);
  }

  var navigationBuildTimer = null;
  function scheduleNavigationBuild() {
    window.clearTimeout(navigationBuildTimer);
    navigationBuildTimer = window.setTimeout(buildNavigation, 90);
  }

  function buildNavigation() {
    var items = collectItems();
    if (items.length < 2) {
      var oldNav = document.getElementById(navId);
      if (oldNav) oldNav.remove();
      lastSignature = '';
      return;
    }

    roleTaskOrder(items);
    items.forEach(function (item, index) {
      item.id = ensureItemId(item, index);
      item.category = categoryFor(item.label);
    });

    var signature = items.map(function (item) {
      return item.id + '|' + item.label;
    }).join('||');

    var existing = document.getElementById(navId);
    if (existing && signature === lastSignature) return;
    if (existing && existing._slfaSectionObserver) existing._slfaSectionObserver.disconnect();

    var labels = currentLabels();
    var nav = document.createElement('nav');
    nav.className = 'slfa-workspace-nav';
    nav.id = navId;
    nav.setAttribute('aria-label', labels.navigation);

    var mainDetails = document.createElement('details');
    mainDetails.className = 'slfa-workspace-nav__main';
    mainDetails.open = true;

    var summary = document.createElement('summary');
    summary.className = 'slfa-workspace-nav__main-summary';
    var title = document.createElement('span');
    title.className = 'slfa-workspace-nav__title';
    title.textContent = labels.navigation;
    var hint = document.createElement('span');
    hint.className = 'slfa-workspace-nav__hint';
    hint.textContent = labels.shortcut;
    summary.appendChild(title);
    summary.appendChild(hint);
    mainDetails.appendChild(summary);

    var hero = document.createElement('div');
    hero.className = 'slfa-workspace-nav__hero';
    var roleChip = document.createElement('span');
    roleChip.className = 'slfa-workspace-nav__role';
    roleChip.textContent = roleTitle() + ' ' + labels.roleSuffix;
    var intro = document.createElement('p');
    intro.className = 'slfa-workspace-nav__intro';
    intro.textContent = labels.workIntro;
    var taskSummary = document.createElement('span');
    taskSummary.className = 'slfa-workspace-nav__task-total';
    taskSummary.textContent = items.length + ' ' + labels.taskAreas;
    hero.appendChild(roleChip);
    hero.appendChild(intro);
    hero.appendChild(taskSummary);
    nav.appendChild(hero);

    var panel = document.createElement('div');
    panel.className = 'slfa-workspace-nav__panel';

    var searchLabel = document.createElement('label');
    searchLabel.className = 'slfa-workspace-nav__search';
    var searchText = document.createElement('span');
    searchText.textContent = labels.search;
    var search = document.createElement('input');
    search.type = 'search';
    search.className = 'slfa-workspace-nav__search-input';
    search.placeholder = labels.searchPlaceholder;
    search.setAttribute('aria-label', labels.search);
    search.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    search.autocomplete = 'off';
    search.spellcheck = false;
    searchLabel.appendChild(searchText);
    searchLabel.appendChild(search);
    var resultCount = document.createElement('span');
    resultCount.className = 'slfa-workspace-nav__result-count';
    resultCount.setAttribute('aria-live', 'polite');
    resultCount.textContent = items.length === 1 ? labels.resultOne : items.length + ' ' + labels.resultMany;
    panel.appendChild(searchLabel);
    panel.appendChild(resultCount);

    var groups = document.createElement('div');
    groups.className = 'slfa-workspace-nav__groups';
    var empty = document.createElement('p');
    empty.className = 'slfa-workspace-nav__empty';
    empty.setAttribute('role', 'status');
    empty.textContent = labels.noResults;
    empty.hidden = true;

    var order = ['dashboard', 'competition', 'match', 'people', 'media', 'governance', 'other'];
    var buckets = {};
    order.forEach(function (key) { buckets[key] = []; });
    items.forEach(function (item) { buckets[item.category].push(item); });
    order.sort(function (a, b) {
      var aPriority = buckets[a].length ? Math.min.apply(null, buckets[a].map(function (item) { return item.priority; })) : 9999;
      var bPriority = buckets[b].length ? Math.min.apply(null, buckets[b].map(function (item) { return item.priority; })) : 9999;
      return aPriority - bPriority;
    });

    var groupRecords = [];
    var linkById = {};

    order.forEach(function (key) {
      if (!buckets[key].length) return;
      var groupDetails = document.createElement('details');
      groupDetails.className = 'slfa-workspace-nav__group';
      groupDetails.open = groupRecords.length === 0;
      groupDetails.addEventListener('toggle', function () {
        if (!groupDetails.open || search.value.trim()) return;
        groupRecords.forEach(function (other) {
          if (other.node !== groupDetails) other.node.open = false;
        });
      });

      var groupSummary = document.createElement('summary');
      var groupTitle = document.createElement('span');
      groupTitle.textContent = labels[key];
      var count = document.createElement('span');
      count.className = 'slfa-workspace-nav__count';
      count.textContent = String(buckets[key].length);
      groupSummary.appendChild(groupTitle);
      groupSummary.appendChild(count);
      groupDetails.appendChild(groupSummary);

      var links = document.createElement('div');
      links.className = 'slfa-workspace-nav__links';
      var groupLinks = [];

      buckets[key].forEach(function (item) {
        var link = document.createElement('a');
        link.href = '#' + item.id;
        link.className = 'slfa-workspace-task-card';
        link.setAttribute('data-workspace-target', item.id);
        link.setAttribute('aria-label', item.label + ' — ' + labels.openTask);
        if (item.priority < 100 && item.priority === 0) {
          link.classList.add('is-recommended');
          var badge = document.createElement('span');
          badge.className = 'slfa-workspace-task-card__badge';
          badge.textContent = labels.startHere;
          link.appendChild(badge);
        }
        var cardTitle = document.createElement('strong');
        cardTitle.className = 'slfa-workspace-task-card__title';
        cardTitle.textContent = item.label;
        var cardDescription = document.createElement('span');
        cardDescription.className = 'slfa-workspace-task-card__description';
        cardDescription.textContent = taskDescription(item.label);
        var cardAction = document.createElement('span');
        cardAction.className = 'slfa-workspace-task-card__action';
        cardAction.textContent = labels.openTask + ' →';
        link.appendChild(cardTitle);
        link.appendChild(cardDescription);
        link.appendChild(cardAction);
        link.addEventListener('click', function () {
          if (item.kind === 'accordion') item.node.open = true;
          setCurrent(item, link);
          mainDetails.open = false;
          window.requestAnimationFrame(function () {
            var focusTarget = item.kind === 'accordion' ? item.node.querySelector(':scope > summary') : item.node;
            if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
          });
        });
        links.appendChild(link);
        groupLinks.push({ item: item, link: link });
        linkById[item.id] = link;
      });

      groupDetails.appendChild(links);
      groups.appendChild(groupDetails);
      groupRecords.push({ node: groupDetails, links: groupLinks });
    });

    panel.appendChild(groups);
    panel.appendChild(empty);
    mainDetails.appendChild(panel);
    nav.appendChild(mainDetails);

    var currentLabel = '';
    var currentItem = null;
    function setCurrent(item, clickedLink) {
      currentItem = item;
      currentLabel = item ? item.label : '';
      hint.textContent = currentLabel ? labels.current + ': ' + currentLabel + ' · Ctrl+K' : labels.shortcut;
      Object.keys(linkById).forEach(function (id) {
        linkById[id].removeAttribute('aria-current');
        linkById[id].classList.remove('is-current');
      });
      var link = clickedLink || (item && linkById[item.id]);
      if (link) {
        link.setAttribute('aria-current', 'location');
        link.classList.add('is-current');
      }
    }

    function filterItems() {
      var query = String(search.value || '').trim().toLowerCase();
      var matches = 0;
      groupRecords.forEach(function (group) {
        var groupMatches = 0;
        group.links.forEach(function (record) {
          var searchable = itemSearchText(record.item, labels[record.item.category]);
          var terms = query.split(/\s+/).filter(Boolean);
          var visible = !query || terms.every(function (term) { return searchable.indexOf(term) !== -1; });
          record.link.hidden = !visible;
          if (visible) groupMatches += 1;
        });
        group.node.hidden = groupMatches === 0;
        if (query && groupMatches) group.node.open = true;
        if (!query) group.node.open = false;
        matches += groupMatches;
      });
      empty.hidden = matches !== 0;
      resultCount.textContent = query
        ? (matches === 1 ? labels.resultOne : matches + ' ' + labels.resultMany)
        : items.length + ' ' + labels.resultMany;
    }

    search.addEventListener('input', filterItems);
    search.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        search.value = '';
        filterItems();
        search.blur();
        mainDetails.open = false;
      } else if (event.key === 'Enter') {
        var first = nav.querySelector('.slfa-workspace-nav__links a:not([hidden])');
        if (first) first.click();
      }
    });

    if (window.slfaTranslateDOM) window.slfaTranslateDOM(nav);
    if (existing) existing.remove();
    insertNav(nav);
    lastSignature = signature;

    if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        var visible = entries.filter(function (entry) { return entry.isIntersecting; })
          .sort(function (a, b) {
            return Math.abs(a.boundingClientRect.top - 110) - Math.abs(b.boundingClientRect.top - 110);
          });
        if (!visible.length) return;
        var target = visible[0].target;
        var item = items.find(function (candidate) { return candidate.node === target; });
        if (item && item !== currentItem) setCurrent(item);
      }, { rootMargin: '-8% 0px -68% 0px', threshold: 0 });
      items.forEach(function (item) { observer.observe(item.node); });
      nav._slfaSectionObserver = observer;
    }
  }

  buildNavigation();
  var observer = new MutationObserver(scheduleNavigationBuild);
  // Rebuild only when the available sections change, not when forms or tabs change state.
  observer.observe(workspace, { childList: true, subtree: true, characterData: true });
  window.addEventListener('storage', function (event) {
    if (event.key === 'slfa_lang') buildNavigation();
  });
  window.addEventListener('slfa:language-changed', buildNavigation);
  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.altKey) return;
    var key = String(event.key || '').toLowerCase();
    var shortcut = (event.ctrlKey || event.metaKey) && key === 'k';
    var slashShortcut = key === '/' && !event.ctrlKey && !event.metaKey;
    if (!shortcut && !slashShortcut) return;
    var target = event.target;
    var editing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if (editing && !shortcut) return;
    if (editing && shortcut && target !== document.querySelector('.slfa-workspace-nav__search-input')) return;
    var nav = document.getElementById(navId);
    var details = nav && nav.querySelector('.slfa-workspace-nav__main');
    var input = nav && nav.querySelector('.slfa-workspace-nav__search-input');
    if (!details || !input) return;
    event.preventDefault();
    details.open = true;
    window.requestAnimationFrame(function () { input.focus(); });
  });

})();
