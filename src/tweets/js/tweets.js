(function () {
  'use strict';

  // Dev-only: on the Eleventy livereload server (:8080) the API is served by
  // php -S on :8123. Production stays same-origin (CSP connect-src 'self').
  const API = location.port === '8080' ? '//' + location.hostname + ':8123/tweets/api.php' : '/tweets/api.php';

  var resultsEl = document.getElementById('results');
  var pagerEl = document.getElementById('pager');
  var prevEl = document.getElementById('prev-page');
  var nextEl = document.getElementById('next-page');
  var statusEl = document.getElementById('page-status');
  var formEl = document.getElementById('tweet-search');

  function currentParams() {
    return new URLSearchParams(window.location.search);
  }

  function load(params) {
    var page = parseInt(params.get('page') || '1', 10);
    if (!isFinite(page) || page < 1) {
      page = 1;
    }

    var api = new URLSearchParams();
    api.set('page', String(page));
    var q = params.get('q');
    var year = params.get('year');
    if (q) {
      api.set('q', q);
    }
    if (year) {
      api.set('year', year);
    }

    resultsEl.textContent = 'Loading…';

    fetch(API + '?' + api.toString(), {
      headers: { Accept: 'application/json' }
    })
      .then(function (response) {
        return response.json().then(function (data) {
          return { ok: response.ok, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok) {
          renderError(result.data && result.data.error);
          return;
        }
        render(result.data);
      })
      .catch(function () {
        renderError('Request failed.');
      });
  }

  function renderError(message) {
    resultsEl.textContent = '';
    var p = document.createElement('p');
    p.textContent = message || 'Something went wrong.';
    resultsEl.appendChild(p);
    pagerEl.hidden = true;
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Some archived text (2008-era raw URLs, flattened RT stubs whose t.co
  // tokens lost entity records) has http(s) links with no matching entity.
  // Match only gap text, so entity-rendered links can't double-link.
  var BARE_URL_RE = /https?:\/\/\S+/g;
  var TRAILING_PUNCT = /[.,;:!?'"\u2019\u201d)\]}]+$/;

  function appendTextWithBareLinks(frag, text) {
    BARE_URL_RE.lastIndex = 0;
    var pos = 0;
    var match;
    while ((match = BARE_URL_RE.exec(text)) !== null) {
      var before = text.slice(pos, match.index);
      var url = match[0];
      var punct = TRAILING_PUNCT.exec(url);
      if (punct) {
        url = url.slice(0, url.length - punct[0].length);
        before = before + punct[0];
      }
      if (before) {
        frag.appendChild(document.createTextNode(before));
      }
      var a = document.createElement('a');
      a.textContent = url;
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener nofollow';
      a.title = url;
      frag.appendChild(a);
      pos = match.index + match[0].length;
    }
    if (pos === 0) {
      frag.appendChild(document.createTextNode(text));
    } else if (pos < text.length) {
      frag.appendChild(document.createTextNode(text.slice(pos)));
    }
  }

  // Twitter-style linkification: split full_text by entity indices and turn
  // each entity into an <a>. Indices arrive as JSON values (ints from the
  // DB, but coerce defensively); invalid or out-of-range ones are skipped.
  function buildLinkedText(text, entities) {
    var frag = document.createDocumentFragment();
    var segments = [];

    function addKind(list, kind, mapFn) {
      (list || []).forEach(function (e) {
        var indices = e.indices;
        if (!Array.isArray(indices)) {
          return;
        }
        var start = parseInt(indices[0], 10);
        var end = parseInt(indices[1], 10);
        if (!isFinite(start) || !isFinite(end) || start >= end ||
            end > text.length) {
          return;
        }
        var seg = mapFn(e);
        seg.start = start;
        seg.end = end;
        segments.push(seg);
      });
    }

    entities = entities || {};
    addKind(entities.urls, 'url', function (e) {
      return {
        kind: 'url',
        label: e.display_url,
        href: e.expanded_url,
        title: e.expanded_url
      };
    });
    addKind(entities.media, 'url', function (e) {
      return {
        kind: 'url',
        label: e.display_url,
        href: e.expanded_url,
        title: e.expanded_url
      };
    });
    addKind(entities.users, 'user', function (e) {
      var href = 'https://twitter.com/' + encodeURIComponent(e.screen_name);
      return {
        kind: 'user',
        label: '@' + e.screen_name,
        href: href,
        title: href
      };
    });
    addKind(entities.tags, 'tag', function (e) {
      return {
        kind: 'tag',
        label: '#' + e.text,
        href: '/tweets/?q=' + encodeURIComponent(e.text)
      };
    });

    var PRIORITY = { url: 0, user: 1, tag: 2 };
    segments.sort(function (a, b) {
      if (a.start !== b.start) {
        return a.start - b.start;
      }
      return PRIORITY[a.kind] - PRIORITY[b.kind];
    });

    // Greedy: keep non-overlapping segments in order.
    var kept = [];
    var prevEnd = 0;
    segments.forEach(function (seg) {
      if (seg.start < prevEnd) {
        return;
      }
      kept.push(seg);
      prevEnd = seg.end;
    });

    var pos = 0;
    kept.forEach(function (seg) {
      if (seg.start > pos) {
        appendTextWithBareLinks(frag, text.slice(pos, seg.start));
      }
      if (seg.kind === 'url' && !/^https?:\/\//i.test(seg.href || '')) {
        // Not a web URL: render the raw token as plain text, never an href.
        frag.appendChild(document.createTextNode(text.slice(seg.start, seg.end)));
      } else {
        var a = document.createElement('a');
        a.textContent = seg.label;
        a.href = seg.href;
        if (seg.kind === 'url' || seg.kind === 'user') {
          a.target = '_blank';
          a.rel = 'noopener nofollow';
          a.title = seg.title;
        }
        frag.appendChild(a);
      }
      pos = seg.end;
    });
    if (pos < text.length) {
      appendTextWithBareLinks(frag, text.slice(pos));
    }
    return frag;
  }

  // created_at is ISO-8601 UTC; format by string split so no local-timezone
  // shifting can occur (new Date() would re-render the hour).
  function formatTweetDate(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
    if (!match) {
      return iso;
    }
    var monthIndex = parseInt(match[2], 10) - 1;
    var day = parseInt(match[3], 10);
    return MONTHS[monthIndex] + ' ' + day + ', ' + match[1] +
      ' at ' + match[4] + ':' + match[5] + ' UTC';
  }

  function render(data) {
    var meta = data.meta;
    resultsEl.textContent = '';

    var list = document.createElement('ul');

    (data.tweets || []).forEach(function (tweet) {
      var li = document.createElement('li');

      if (tweet.full_text.indexOf('RT @') === 0) {
        li.className = 'retweet';
      }

      var card = document.createElement('div');
      card.className = 'card';

      var dateBlock = document.createElement('div');

      var dateTop = document.createElement('span');
      var dayEl = document.createElement('span');
      dayEl.className = 'day';
      dayEl.textContent = /(\d{2})/.exec(tweet.created_at)[0] + ', ';
      var monthEl = document.createElement('span');
      monthEl.className = 'month';
      monthEl.textContent =
        MONTHS[parseInt(tweet.created_at.slice(5, 7), 10) - 1];
      dateTop.appendChild(dayEl);
      dateTop.appendChild(monthEl);

      var dateBottom = document.createElement('span');
      var yearEl = document.createElement('span');
      yearEl.className = 'year';
      yearEl.textContent = tweet.created_at.slice(0, 4);
      dateBottom.appendChild(yearEl);

      dateBlock.appendChild(dateTop);
      dateBlock.appendChild(dateBottom);

      var textBlock = document.createElement('div');

      var heading = document.createElement('h3');
      if (tweet.snippet) {
        // Search mode: plain FTS snippet, no linkification inside snippets.
        heading.textContent = tweet.snippet;
      } else {
        heading.appendChild(buildLinkedText(tweet.full_text, tweet.entities));
      }

      var metaP = document.createElement('p');
      metaP.className = 'meta';
      metaP.textContent = formatTweetDate(tweet.created_at);
      if (tweet.in_reply_to_screen_name) {
        metaP.appendChild(
          document.createTextNode(' · In reply to ')
        );
        var replyLink = document.createElement('a');
        replyLink.textContent = '@' + tweet.in_reply_to_screen_name;
        replyLink.href = 'https://twitter.com/' +
          encodeURIComponent(tweet.in_reply_to_screen_name);
        replyLink.target = '_blank';
        replyLink.rel = 'noopener nofollow';
        metaP.appendChild(replyLink);
      }

      textBlock.appendChild(heading);
      textBlock.appendChild(metaP);

      card.appendChild(dateBlock);
      card.appendChild(textBlock);
      li.appendChild(card);

      list.appendChild(li);
    });

    if (!list.childNodes.length) {
      var empty = document.createElement('p');
      empty.textContent = 'No tweets found.';
      resultsEl.appendChild(empty);
    } else {
      resultsEl.appendChild(list);
    }

    var totalPages = Math.max(1, Math.ceil(meta.results / meta.pageSize));
    statusEl.textContent = 'Page ' + meta.page + ' of ' + totalPages +
      ' (' + meta.results + ' results)';
    pagerEl.hidden = meta.results === 0;
    prevEl.disabled = meta.page <= 1;
    nextEl.disabled = meta.page >= totalPages;
  }

  function goTo(params) {
    var url = window.location.pathname +
      (params.toString() ? '?' + params.toString() : '');
    window.history.pushState({}, '', url);
    load(params);
  }

  formEl.addEventListener('submit', function (event) {
    event.preventDefault();
    var params = currentParams();
    var value = new FormData(formEl).get('q');
    if (value) {
      params.set('q', String(value));
    } else {
      params.delete('q');
    }
    params.delete('page');
    goTo(params);
  });

  prevEl.addEventListener('click', function () {
    var params = currentParams();
    var page = parseInt(params.get('page') || '1', 10);
    params.set('page', String(Math.max(1, (isFinite(page) ? page : 1) - 1)));
    goTo(params);
  });

  nextEl.addEventListener('click', function () {
    var params = currentParams();
    var page = parseInt(params.get('page') || '1', 10);
    params.set('page', String((isFinite(page) ? page : 1) + 1));
    goTo(params);
  });

  document.querySelectorAll('.tweet-years a').forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      var params = currentParams();
      params.set('year', link.textContent.trim());
      params.delete('q');
      params.delete('page');
      goTo(params);
    });
  });

  window.addEventListener('popstate', function () {
    load(currentParams());
  });

  load(currentParams());
})();
