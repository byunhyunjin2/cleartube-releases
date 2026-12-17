// ClearTube TV 광고 제거 스크립트.
// TV 서비스가 디버거로 youtube.com/tv 페이지가 시작될 때 가장 먼저 넣는다.
// 유튜브 TV 화면은 서버 응답(JSON)을 받아 광고를 띄우므로, 그 응답에서 광고 정보만 지운다.
// 규칙 출처: uBlock Origin(uAssets filters.txt)·Brave 목록의 유튜브 규칙
//   json-prune(adPlacements/playerAds/adSlots), trusted-replace-xhr-response("adPlacements"→"no_ads"),
//   set(ytInitialPlayerResponse.*), json-prune(reelWatchEndpoint.adClientParams.isAd)
// 이 파일은 TV가 켤 때마다 공개 배포 저장소(cleartube-releases/tv/adblock.js)에서 새로 받는다:
// 여기를 고친 뒤 그 저장소에도 같은 파일을 올리면 TV에 다시 설치하지 않아도 된다.
(function () {
  if (window.__clearTube) return;
  window.__clearTube = { cleaned: 0 };

  // 영상 광고·광고 구간 정보
  var AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];
  // 목록 안에 끼어 있는 광고 칸 (홈 상단 광고, 추천 사이 광고 등)
  var AD_ITEM = /^(adSlotRenderer|tvMastheadRenderer|promotedSparklesWebRenderer|promotedVideoRenderer|statementBannerRenderer)$/;
  // 광고 정보가 실려 오는 주소 (uBO의 propsToMatch와 같은 범위)
  var AD_URL = /\/player(\?|$)|get_watch|playlist\?|watch\?|resolve_url|reel_watch_sequence|^\W+$/;

  function isAdItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    var keys = Object.keys(item);
    if (keys.length === 1 && AD_ITEM.test(keys[0])) return true;
    // 쇼츠 사이 광고
    var reel = item.command && item.command.reelWatchEndpoint;
    return !!(reel && reel.adClientParams && reel.adClientParams.isAd);
  }

  function clean(node, depth) {
    if (!node || typeof node !== 'object' || depth > 60) return;
    if (Array.isArray(node)) {
      for (var i = node.length - 1; i >= 0; i--) {
        if (isAdItem(node[i])) { node.splice(i, 1); window.__clearTube.cleaned++; }
        else clean(node[i], depth + 1);
      }
      return;
    }
    for (var k = 0; k < AD_KEYS.length; k++) {
      if (AD_KEYS[k] in node) { delete node[AD_KEYS[k]]; window.__clearTube.cleaned++; }
    }
    for (var key in node) {
      if (Object.prototype.hasOwnProperty.call(node, key)) clean(node[key], depth + 1);
    }
  }

  // 유튜브 응답에만 손댄다 (responseContext가 있는 객체)
  function cleanResponse(result) {
    if (result && typeof result === 'object' && (result.responseContext || Array.isArray(result))) clean(result, 0);
    return result;
  }

  // 응답 원문에서 광고 키 이름을 바꿔 버린다 (어떤 방법으로 읽든 광고로 쓰이지 못하게)
  function cleanText(url, text) {
    if (typeof text !== 'string' || !AD_URL.test(url || '') || !/"ad(Placements|Slots)"/.test(text)) return text;
    window.__clearTube.cleaned++;
    return text.replace(/"adPlacements"/g, '"no_ads"').replace(/"adSlots"/g, '"no_ads"');
  }

  // 1) JSON.parse
  var parse = JSON.parse;
  JSON.parse = function () {
    return cleanResponse(parse.apply(this, arguments));
  };

  // 2) fetch 응답
  if (window.Response) {
    var json = Response.prototype.json, text = Response.prototype.text;
    Response.prototype.json = function () {
      return json.apply(this, arguments).then(cleanResponse);
    };
    Response.prototype.text = function () {
      var url = this.url;
      return text.apply(this, arguments).then(function (t) { return cleanText(url, t); });
    };
  }

  // 3) XMLHttpRequest 응답
  var XP = window.XMLHttpRequest && XMLHttpRequest.prototype;
  if (XP) {
    var open = XP.open;
    XP.open = function (method, url) {
      this.__ctUrl = String(url);
      return open.apply(this, arguments);
    };
    ['responseText', 'response'].forEach(function (name) {
      var d = Object.getOwnPropertyDescriptor(XP, name);
      if (!d || !d.get) return;
      Object.defineProperty(XP, name, {
        configurable: true,
        enumerable: d.enumerable,
        get: function () {
          var v = d.get.call(this);
          return typeof v === 'string' ? cleanText(this.__ctUrl, v) : cleanResponse(v);
        }
      });
    });
  }

  // 4) 페이지에 처음부터 박혀 오는 영상 정보
  ['ytInitialPlayerResponse', 'ytInitialData'].forEach(function (name) {
    var value = window[name];
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get: function () { return value; },
        set: function (v) { value = cleanResponse(v); }
      });
      if (value) cleanResponse(value);
    } catch (e) { }
  });
})();
