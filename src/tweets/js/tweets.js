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

  function render(data) {
    var meta = data.meta;
    resultsEl.textContent = '';

    var list = document.createElement('ul');

    (data.tweets || []).forEach(function (tweet) {
      var li = document.createElement('li');

      var time = document.createElement('time');
      time.dateTime = tweet.created_at;
      time.textContent = tweet.created_at;

      var p = document.createElement('p');
      p.textContent = tweet.full_text;

      li.appendChild(time);
      li.appendChild(p);

      if (tweet.in_reply_to_screen_name) {
        var reply = document.createElement('p');
        reply.className = 'reply-to';
        reply.textContent = 'In reply to @' + tweet.in_reply_to_screen_name;
        li.appendChild(reply);
      }

      if (tweet.snippet) {
        var snip = document.createElement('p');
        snip.className = 'snippet';
        snip.textContent = tweet.snippet;
        li.appendChild(snip);
      }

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
