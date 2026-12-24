'use strict';

const app = document.querySelector('#app');
const screens = document.querySelector('#screens');
const overlays = document.querySelector('#overlays');
const views = {};
const overlayNames = new Set(['upload', 'filters', 'hashtags', 'manual', 'basicTags', 'customTags']);
const find = (parent, selector) => parent.querySelector(selector);
const all = (parent, selector) => [...parent.querySelectorAll(selector)];
const node = id => app.querySelector(`[data-node-id="${id}"]`);
const named = (parent, name) => find(parent, `[data-name="${name}"]`);
const label = element => element.textContent.trim().replace(/\s+/g, ' ');
const say = message => { document.querySelector('#announcement').textContent = message; };

for (const template of document.querySelectorAll('template[id^="view-"]')) {
  const key = template.id.slice(5);
  const view = template.content.firstElementChild.cloneNode(true);
  view.hidden = true;
  view.dataset.view = key;
  views[key] = view;
  (overlayNames.has(key) ? overlays : screens).append(view);
}

let current = 'splash';
let modal;
let priorFocus;
let detailOrigin = 'latest';
let draftOrigin = 'latest';
let activePost = '오늘의 다이어리';
let photoIndex = 0;
const samplePost = activePost;
const posts = new Map();
const savedPosts = new Set();
const publishedPosts = [];
const comments = new Map();
const mainFilters = new Set(['#빈티지', '#하늘색다꾸']);
const draftBasic = new Set(['#빈티지', '#스티커']);
const draftCustom = new Set(['#겨울의기록']);
const galleryTabs = ['latest', 'recommended', 'filtered'];
const actions = new WeakMap();
let activeGray;
let mediaType = '전체';
let itemCategory = '전체';
let selectedItems = new Set([0, 2]);
let addedItems = [];
let draftPhotos = [];
let manualPhoto;
let manualPhotoUrl = '';
let allowComments = true;

function action(element, fn, name) {
  if (!element) return;
  actions.set(element, fn);
  element.dataset.activate = '';
  if (!element.matches('button, input, select, textarea, a[href]')) {
    element.setAttribute('role', 'button');
    element.tabIndex = 0;
  }
  if (name) element.setAttribute('aria-label', name);
}

function gray(element, type) {
  element.dataset.fallback = type || 'control';
  element.setAttribute('aria-pressed', 'false');
  action(element, () => {
    const wasActive = activeGray === element;
    if (activeGray) {
      activeGray.classList.remove('gray-active');
      activeGray.setAttribute('aria-pressed', 'false');
    }
    activeGray = wasActive ? undefined : element;
    if (activeGray) {
      activeGray.classList.add('gray-active');
      activeGray.setAttribute('aria-pressed', 'true');
    }
  });
}

app.addEventListener('click', event => {
  const element = event.target.closest('[data-activate]');
  if (!element || element.disabled) return;
  event.preventDefault();
  actions.get(element)?.();
});

app.addEventListener('keydown', event => {
  if (event.key === 'Escape' && modal) closeOverlay();
  const element = event.target;
  if (element.matches('[data-activate][role="button"]:not(button)') && [' ', 'Enter'].includes(event.key)) {
    event.preventDefault();
    actions.get(element)?.();
  }
  if (event.key === 'Tab' && modal) {
    const focusable = all(views[modal], 'button, [tabindex="0"], input, select, textarea')
      .filter(el => !el.disabled && el.getClientRects().length);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && element === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && element === last) {
      event.preventDefault();
      first?.focus();
    }
  }
});

function navigate(next, {keepScroll = false} = {}) {
  closeOverlay(false);
  const hadFocus = app.contains(document.activeElement);
  views[current].hidden = true;
  current = next;
  const view = views[next];
  view.hidden = false;
  if (!keepScroll) all(view, '[class*="overflow-y-auto"]').forEach(scroll => { scroll.scrollTop = 0; });
  if (hadFocus) {
    view.tabIndex = -1;
    view.focus({preventScroll: true});
  }
}

function openOverlay(next) {
  if (!modal) priorFocus = document.activeElement;
  else views[modal].hidden = true;
  modal = next;
  const view = views[next];
  overlays.hidden = false;
  screens.inert = true;
  view.hidden = false;
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.setAttribute('aria-label', view.dataset.name.replace('오버레이 · ', ''));
  view.tabIndex = -1;
  view.focus({preventScroll: true});
}

function closeOverlay(restoreFocus = true) {
  if (!modal) return;
  views[modal].hidden = true;
  overlays.hidden = true;
  screens.inert = false;
  modal = undefined;
  if (restoreFocus && priorFocus?.isConnected) priorFocus.focus({preventScroll: true});
  priorFocus = undefined;
}

function replaceTextField(text, options = {}) {
  const parent = text.parentElement;
  const field = document.createElement(options.multiline ? 'textarea' : 'input');
  field.className = text.className + ' live-input';
  if (text.dataset.nodeId) field.dataset.nodeId = text.dataset.nodeId;
  field.style.width = options.width || '100%';
  if (options.multiline) field.rows = 2;
  else field.type = options.type || 'text';
  field.value = options.value ?? text.textContent.trim();
  field.placeholder = options.placeholder || '';
  field.setAttribute('aria-label', options.label || field.placeholder);
  if (options.maxLength) field.maxLength = options.maxLength;
  text.replaceWith(field);
  parent.classList.add('input-wrap');
  return field;
}

function pill(text, selected, handler, remove = false) {
  const button = document.createElement('button');
  button.className = 'state-chip';
  button.type = 'button';
  button.textContent = remove ? `${text} ×` : text;
  button.setAttribute('aria-pressed', String(selected));
  if (remove) button.setAttribute('aria-label', `${text} 제거`);
  action(button, handler);
  return button;
}

function toggle(set, entry) {
  if (set.has(entry)) set.delete(entry);
  else set.add(entry);
}

function showPills(container, entries, onClick, {remove = true, horizontal = false} = {}) {
  container.classList.add('chip-strip');
  container.classList.toggle('applied-strip', horizontal);
  container.replaceChildren(...[...entries].map(entry => pill(entry, true, () => onClick(entry), remove)));
}

for (const key of overlayNames) {
  const view = views[key];
  action(named(view, '배경 Dim · 눌러 닫기'), () => closeOverlay(), '닫기');
  action(named(view, '핸들'), () => closeOverlay(), '닫기');
}

function resetDraft() {
  titleInput.value = samplePost;
  bodyInput.value = sampleBody;
  updateBodyCount();
  draftBasic.clear();
  ['#빈티지', '#스티커'].forEach(tag => draftBasic.add(tag));
  draftCustom.clear();
  draftCustom.add('#겨울의기록');
  selectedItems = new Set([0, 2]);
  addedItems = [];
  draftPhotos = [];
  allowComments = true;
  renderDraft();
  renderDraftTags();
}

for (const key of [...galleryTabs, 'saved', 'profile']) {
  const view = views[key];
  const nav = named(view, '하단 GNB');
  for (const element of all(nav, '[data-name^="GNB /"]')) {
    const name = label(element);
    const route = {갤러리: 'latest', 마음함: 'saved', 프로필: 'profile'}[name];
    if (route) action(element, () => navigate(route));
    if (name === '탐색') action(element, () => openOverlay('filters'));
    if (name === '업로드') action(element, () => {
      draftOrigin = current;
      resetDraft();
      openOverlay('upload');
    });
  }
}

for (const key of galleryTabs) {
  const view = views[key];
  action(named(view, '최신'), () => navigate('latest'));
  action(named(view, '추천'), () => navigate('recommended'));
  action(named(view, '검색'), () => openOverlay('filters'), '검색');
}
action(node('451:1622'), () => openOverlay('filters'));
gray(node('451:2373'), 'tab');
action(node('451:2371'), () => {
  activeGray?.classList.remove('gray-active');
  activeGray?.setAttribute('aria-pressed', 'false');
  activeGray = undefined;
});
for (const id of ['451:2452', '451:2457', '451:2469', '451:2472', '451:2475']) gray(node(id));

function connectCard(card, origin, knownKey) {
  const info = named(card, '게시물 정보');
  const [title, author] = all(info, 'p').map(label);
  const heart = find(card, '[data-name^="마음 /"]');
  const thumb = named(card, '작품 썸네일');
  const key = knownKey || (origin === 'saved' ? `saved-fixture:${title}` : title);
  if (!posts.has(key)) {
    posts.set(key, {title, author, art: thumb.firstElementChild.cloneNode(true),
      width: 156, height: card.dataset.name.includes('/ 208') ? 208 : 156});
  }
  if (origin === 'saved' && !knownKey) savedPosts.add(key);
  card.dataset.post = key;
  action(card, () => openPost(key, origin), title);
  if (heart) {
    heart.dataset.heart = key;
    heart.classList.add('saved-heart');
    action(heart, () => toggleSaved(key), `${title} 마음`);
  }
}

const cardSelector = '[data-name^="갤러리 카드 /"]';
for (const key of [...galleryTabs, 'saved']) {
  all(views[key], cardSelector).forEach(card => connectCard(card, key));
}

const savedLeft = named(views.saved, '왼쪽 열');
const savedRight = named(views.saved, '오른쪽 열');
const savedInitialCards = all(views.saved, cardSelector);
const addedSavedCards = new Map();
for (const [index, card] of all(node('451:2458'), '[data-name^="내 게시물"]').entries()) {
  const key = ['작은 정원', 'saved-fixture:하루의 마무리', 'saved-fixture:하루의 마무리'][index];
  action(card, () => openPost(key, 'profile'), posts.get(key).title);
}

function refreshSaved() {
  for (const heart of all(screens, '[data-heart]')) {
    const isSaved = savedPosts.has(heart.dataset.heart);
    heart.classList.toggle('is-saved', isSaved);
    heart.setAttribute('aria-pressed', String(isSaved));
  }
  for (const card of savedInitialCards) card.hidden = !savedPosts.has(card.dataset.post);
  for (const [title, card] of addedSavedCards) card.hidden = !savedPosts.has(title);
  for (const title of savedPosts) {
    if (savedInitialCards.some(card => card.dataset.post === title) || addedSavedCards.has(title)) continue;
    const source = all(views.latest, cardSelector).find(card => card.dataset.post === title)
      || all(views.recommended, cardSelector).find(card => card.dataset.post === title);
    if (!source) {
      const button = document.createElement('button');
      button.className = 'state-chip';
      button.textContent = posts.get(title).title;
      action(button, () => openPost(title, 'saved'));
      savedLeft.prepend(button);
      addedSavedCards.set(title, button);
      continue;
    }
    const clone = source.cloneNode(true);
    [clone, ...all(clone, '[data-node-id]')].forEach(el => el.removeAttribute('data-node-id'));
    connectCard(clone, 'saved', title);
    const heart = find(clone, '[data-heart]');
    heart.classList.add('is-saved');
    heart.setAttribute('aria-pressed', 'true');
    (title === samplePost ? savedLeft : savedRight).prepend(clone);
    addedSavedCards.set(title, clone);
  }
}

function toggleSaved(title) {
  toggle(savedPosts, title);
  refreshSaved();
  say(savedPosts.has(title) ? '마음함에 저장했습니다.' : '마음함에서 제거했습니다.');
}

const detailLayouts = [
  {key: 'detail', back: '451:2253', author: '451:2261', date: '451:2262', image: '451:2264',
    count: '451:2268', heart: '451:2269', title: '451:2274', body: '451:2275', menu: '451:2257', scroll: '461:1858'},
  {key: 'comments', back: '451:2313', author: '451:2321', date: '451:2322', image: '451:2324',
    count: '451:2328', heart: '451:2329', title: '451:2334', body: '451:2335', menu: '451:2317', scroll: '461:1859'}
];

for (const layout of detailLayouts) {
  const image = node(layout.image);
  layout.originalArt = image.firstElementChild.cloneNode(true);
  layout.originalBody = node(layout.body).cloneNode(true);
  layout.originalDate = node(layout.date).textContent;
  action(node(layout.back), () => navigate(detailOrigin, {keepScroll: true}), '뒤로');
  const heart = node(layout.heart);
  heart.classList.add('saved-heart', 'detail-heart');
  action(heart, () => toggleSaved(activePost), '게시물 마음');
  gray(node(layout.menu));
  gray(named(views[layout.key], '작성자 프로필'));
  all(views[layout.key], '[data-name^="#"]').forEach(tag => action(tag, () => {
    mainFilters.clear();
    mainFilters.add(label(tag));
    renderFilters();
    navigate('filtered');
  }));
}
for (const item of node('451:2286').children) gray(item);
const itemDetailList = node('451:2286');
const sampleItems = [...itemDetailList.children];

function switchDetail(to) {
  const fromLayout = detailLayouts.find(layout => layout.key === current);
  const nextLayout = detailLayouts.find(layout => layout.key === to);
  const scrollTop = node(fromLayout.scroll).scrollTop;
  navigate(to, {keepScroll: true});
  node(nextLayout.scroll).scrollTop = scrollTop;
}

action(node('451:2304'), () => switchDetail('comments'), '댓글');
action(node('451:2343'), () => switchDetail('detail'), '아이템');

function photoCount(post) {
  return post.photos?.length || (activePost === samplePost ? 2 : 1);
}

function openPost(title, origin) {
  if (!posts.has(title)) return;
  detailOrigin = origin;
  activePost = title;
  photoIndex = 0;
  renderDetails();
  navigate('detail');
  node('461:1859').scrollTop = 0;
}

function scaledArtwork(post) {
  const wrapper = document.createElement('div');
  wrapper.className = 'absolute inset-0 overflow-hidden';
  if (post.photos?.length) {
    const media = createMedia(post.photos[photoIndex], 'size-full object-cover');
    if (media.tagName === 'VIDEO') media.controls = true;
    wrapper.append(media);
  } else {
    const ratio = 328 / post.width;
    const crop = document.createElement('div');
    crop.style.cssText = `position:absolute;width:${post.width}px;height:${post.height}px;top:${(210 - ratio * post.height) / 2}px;transform:scale(${ratio});transform-origin:0 0`;
    crop.append(post.art.cloneNode(true));
    wrapper.append(crop);
  }
  return wrapper;
}

function renderDetails() {
  const post = posts.get(activePost);
  for (const layout of detailLayouts) {
    const image = node(layout.image);
    const artwork = activePost === samplePost && photoIndex === 0
      ? layout.originalArt.cloneNode(true) : scaledArtwork(post);
    artwork.classList.remove('pointer-events-none');
    const nextPhoto = () => {
      photoIndex = (photoIndex + 1) % photoCount(post);
      renderDetails();
    };
    const counter = named(image, '이미지 인디케이터 배경');
    if (photoCount(post) > 1) {
      action(counter, nextPhoto, '다음 사진');
      if (!post.photos?.[photoIndex]?.video) action(artwork, nextPhoto, '다음 사진');
    } else {
      actions.delete(counter);
      counter.removeAttribute('data-activate');
      counter.removeAttribute('role');
      counter.removeAttribute('aria-label');
      counter.removeAttribute('tabindex');
      if (!post.photos?.[photoIndex]?.video) gray(artwork);
    }
    image.firstElementChild.replaceWith(artwork);
    if (activePost === samplePost && photoIndex === 1) {
      const secondary = named(views.compose, '이미지 2').firstElementChild.cloneNode(true);
      secondary.classList.remove('pointer-events-none');
      artwork.replaceChildren(secondary);
    }
    node(layout.author).textContent = post.author;
    node(layout.date).textContent = post.date || layout.originalDate;
    node(layout.title).textContent = post.title;
    node(layout.body).replaceWith(layout.originalBody.cloneNode(true));
    if (activePost !== samplePost) {
      const body = node(layout.body);
      body.style.cssText = 'white-space:pre-wrap;line-height:1.4;overflow-wrap:anywhere';
      body.textContent = post.body || '';
    }
    node(layout.count).textContent = `${photoIndex + 1} / ${photoCount(post)}`;
    node(layout.heart).dataset.heart = activePost;
    all(views[layout.key], '[data-name^="#"]').forEach((tag, index) => {
      const value = (post.tags || ['#빈티지', '#스티커', '#겨울의기록'])[index];
      tag.hidden = !value || (activePost !== samplePost && !post.tags);
      if (value) tag.firstElementChild.textContent = value;
    });
  }
  node('451:2358').hidden = post.allowComments === false;
  if (post.items) {
    itemDetailList.replaceChildren(...post.items.map(title => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'draft-item';
      item.textContent = title;
      gray(item);
      return item;
    }));
  } else if (activePost === samplePost) itemDetailList.replaceChildren(...sampleItems);
  else itemDetailList.replaceChildren();
  const itemCount = post.items?.length ?? (activePost === samplePost ? 5 : 0);
  node('451:2303').textContent = `아이템 ${itemCount}`;
  node('451:2344').textContent = `아이템 ${itemCount}`;
  updateComments();
  refreshSaved();
}

const commentButton = node('451:2360');
const commentBox = document.createElement('div');
commentBox.className = commentButton.className.replace('cursor-pointer', '');
commentBox.append(...commentButton.childNodes);
commentButton.replaceWith(commentBox);
const commentInput = replaceTextField(find(commentBox, 'p'), {
  label: '댓글 입력', placeholder: '댓글을 입력해 주세요.', value: '', width: 'calc(100% - 24px)', maxLength: 500
});
const commentList = node('451:2349');
const originalComments = [...commentList.children];
const newComments = document.createElement('div');
newComments.className = 'new-comment-list';
commentList.append(newComments);

function updateComments() {
  const isSample = activePost === samplePost;
  originalComments.forEach(el => { el.hidden = !isSample; });
  newComments.style.marginTop = isSample ? '110px' : '6px';
  newComments.replaceChildren(...(comments.get(activePost) || []).map(text => {
    const row = document.createElement('div');
    row.className = 'new-comment';
    const icon = document.createElement('span');
    icon.className = 'new-comment-icon';
    icon.textContent = '나';
    const content = document.createElement('div');
    const user = document.createElement('strong');
    user.textContent = '나';
    const body = document.createElement('p');
    body.textContent = text;
    content.append(user, body);
    row.append(icon, content);
    return row;
  }));
}

function submitComment() {
  const text = commentInput.value.trim();
  if (!text) return commentInput.focus();
  if (!comments.has(activePost)) comments.set(activePost, []);
  comments.get(activePost).push(text);
  commentInput.value = '';
  updateComments();
  newComments.lastElementChild?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  say('댓글을 등록했습니다.');
}

action(node('451:2362'), submitComment);
commentInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing) submitComment();
});

const titleInput = replaceTextField(node('451:2114'), {label: '제목', width: 'calc(100% - 24px)', maxLength: 80});
const sampleBody = [...node('451:2118').children].map(label).join(' \n');
const bodyInput = replaceTextField(node('451:2118'), {
  label: '내용', value: sampleBody, width: '304px', multiline: true, maxLength: 500
});
bodyInput.style.lineHeight = '21px';
function updateBodyCount() {
  node('451:2119').textContent = `${bodyInput.value.length} / 500`;
}
bodyInput.addEventListener('input', updateBodyCount);

const mediaPick = document.createElement('input');
mediaPick.type = 'file';
mediaPick.accept = 'image/*,video/*';
mediaPick.multiple = true;
mediaPick.hidden = true;
app.append(mediaPick);
mediaPick.addEventListener('change', () => {
  draftPhotos = [...draftPhotos, ...[...mediaPick.files].map(file => ({
    url: URL.createObjectURL(file), video: file.type.startsWith('video/')
  }))].slice(-4);
  mediaPick.value = '';
  renderDraft();
});

const mediaList = node('451:2124');
const defaultMedia = [node('451:2125'), node('451:2128')];
const addMedia = node('451:2129');
const useItems = document.createElement('div');
useItems.className = 'chip-strip';
node('451:2133').before(useItems);

function openMediaPicker(camera) {
  if (current !== 'compose') navigate('compose');
  else closeOverlay();
  if (camera) mediaPick.setAttribute('capture', 'environment');
  else mediaPick.removeAttribute('capture');
  mediaPick.click();
}

action(node('461:1870'), () => openMediaPicker(true));
action(node('461:1876'), () => openMediaPicker(false));
for (const button of [node('451:2123'), addMedia]) {
  action(button, () => {
    openOverlay('upload');
  }, button === addMedia ? '사진 및 동영상 추가' : undefined);
}
defaultMedia.forEach(element => gray(element));

function createMedia(file, className) {
  const element = document.createElement(file.video ? 'video' : 'img');
  element.src = file.url;
  element.className = className;
  if (file.video) {
    element.muted = true;
    element.playsInline = true;
    element.preload = 'metadata';
  } else element.alt = '게시물 첨부 이미지';
  return element;
}

function renderDraft() {
  all(mediaList, '[data-added-media]').forEach(el => el.remove());
  defaultMedia.forEach(el => { el.hidden = draftPhotos.length > 0; });
  mediaList.classList.toggle('has-files', draftPhotos.length > 0);
  for (const file of draftPhotos) {
    const media = createMedia(file, 'new-photo');
    media.dataset.addedMedia = '';
    gray(media);
    addMedia.before(media);
  }
  node('451:2157').textContent = allowComments ? 'ON' : 'OFF';
  node('451:2156').setAttribute('aria-pressed', String(allowComments));
  useItems.replaceChildren(...addedItems.map((item, index) => {
    const button = pill(item.title, true, () => {
      addedItems.splice(index, 1);
      renderDraft();
    }, true);
    button.classList.add('draft-item');
    return button;
  }));
  useItems.hidden = !addedItems.length;
}

action(node('451:2156'), () => {
  allowComments = !allowComments;
  renderDraft();
}, '댓글 허용');
for (const id of ['451:2097', '451:2101']) action(node(id), () => navigate(draftOrigin, {keepScroll: true}));

function publish() {
  const title = titleInput.value.trim();
  if (!title) {
    titleInput.focus();
    return say('제목을 입력해 주세요.');
  }
  const key = `published-${publishedPosts.length + 1}`;
  const sample = posts.get(samplePost);
  const post = {
    ...sample, title, author: '하루의 기록', body: bodyInput.value.trim(), photos: [...draftPhotos],
    date: new Intl.DateTimeFormat('ko-KR', {month: 'long', day: 'numeric'}).format(new Date()),
    tags: [...draftBasic, ...draftCustom], allowComments, items: addedItems.map(item => item.title)
  };
  posts.set(key, post);
  publishedPosts.push(key);
  const button = node('451:2460').cloneNode(true);
  [button, ...all(button, '[data-node-id]')].forEach(el => el.removeAttribute('data-node-id'));
  button.replaceChildren(post.photos.length ? createMedia(post.photos[0], 'size-full object-cover rounded-[6px]')
    : post.art.cloneNode(true));
  action(button, () => openPost(key, 'profile'), title);
  node('451:2458').prepend(button);
  navigate('profile');
  say('게시물을 등록했습니다.');
}
action(node('451:2106'), publish);

const filterTags = {
  '461:1911': '461:1912,461:1913,461:1914,461:1915',
  '461:1918': '461:1919,461:1920,461:1921',
  '461:1924': '461:1925,461:1926,461:1927',
  '461:1935': '461:1936,461:1937,461:1938',
  '465:1941': '465:1942,465:1943,465:1944,465:1945',
  '465:1948': '478:2062,465:1950,465:1951',
  '465:1954': '465:1955,465:1956,465:1957'
};
const tagGroups = Object.entries(filterTags).map(([containerId, ids]) => ({
  container: node(containerId),
  tags: ids.split(',').map(id => label(node(id))),
  set: containerId.startsWith('461:') ? mainFilters : draftBasic
}));

function renderTagGroups(set) {
  for (const group of tagGroups.filter(group => group.set === set)) {
    group.container.classList.add('chip-strip');
    group.container.replaceChildren(...group.tags.map(tag => pill(tag, set.has(tag), () => {
      toggle(set, tag);
      if (set === mainFilters) renderFilters();
      else renderDraftTags();
    })));
  }
}

const testTags = {
  '오늘의 다이어리': ['#빈티지', '#스티커', '#데일리', '#겨울기록', '#마스킹테이프'],
  '빈티지 다꾸': ['#빈티지', '#마스킹테이프', '#위클리', '#메모지'],
  '푸른 색의 기록': ['#하늘색다꾸', '#하늘색스티커', '#하늘의기록', '#하늘감성', '#하늘다이어리', '#컬러풀'],
  '일상의 조각': ['#스티커', '#데일리', '#캐릭터', '#컬러풀'],
  '작은 정원': ['#심플', '#위클리', '#메모지', '#스티커'],
  '주말의 기록': ['#카페다꾸', '#먼슬리', '#데일리', '#빈티지']
};
const results = all(views.filtered, cardSelector);
const noResults = document.createElement('p');
noResults.className = 'frame-empty';
noResults.textContent = '선택한 조건에 맞는 게시물이 없습니다.';
named(views.filtered, '갤러리 스크롤 영역').append(noResults);

function renderFilters() {
  renderTagGroups(mainFilters);
  const remove = tag => {
    mainFilters.delete(tag);
    renderFilters();
    if (current === 'filtered' && !mainFilters.size && mediaType === '전체') navigate('latest');
  };
  showPills(node('461:1903'), mainFilters, remove);
  showPills(node('451:1623'), mainFilters, remove, {horizontal: true});
  node('461:1901').textContent = `선택한 필터 (${mainFilters.size})`;
  const referenceResults = mainFilters.size === 2 && mainFilters.has('#빈티지')
    && mainFilters.has('#하늘색다꾸') && mediaType === '전체';
  for (const card of results) {
    const tags = testTags[card.dataset.post] || [];
    card.hidden = mediaType === '동영상' || !(referenceResults || !mainFilters.size
      || [...mainFilters].some(tag => tags.includes(tag)));
  }
  const total = referenceResults ? 24 : results.filter(card => !card.hidden).length;
  noResults.hidden = total > 0;
  node('451:1621').textContent = `검색 결과 ${total}개`;
  node('461:1948').textContent = `결과 보기 (${total})`;
  renderSearchTags();
}

function renderDraftTags() {
  renderTagGroups(draftBasic);
  showPills(node('465:1933'), draftBasic, tag => {
    draftBasic.delete(tag);
    renderDraftTags();
  });
  for (const [id, set] of [['451:2142', draftBasic], ['451:2151', draftCustom]]) {
    showPills(node(id), set, tag => {
      set.delete(tag);
      renderDraftTags();
    }, {remove: false});
  }
  node('465:1931').textContent = `선택한 기본 태그 (${draftBasic.size})`;
  node('465:1998').textContent = `선택 완료 (${draftBasic.size})`;
  renderSearchTags();
}

action(node('461:1902'), () => {
  mainFilters.clear();
  mediaType = '전체';
  renderMediaTypes();
  renderFilters();
});
action(node('465:1932'), () => {
  draftBasic.clear();
  renderDraftTags();
});
for (const id of ['461:1890', '461:1931']) action(node(id), () => openOverlay('hashtags'));
for (const id of ['465:1920', '465:1961', '451:2150']) action(node(id), () => openOverlay('customTags'));
for (const id of ['451:2141', '465:2003']) action(node(id), () => openOverlay('basicTags'));
for (const id of ['465:1997', '465:2025']) action(node(id), () => closeOverlay());
for (const id of ['461:1971', '461:1993']) action(node(id), () => openOverlay('filters'));
action(node('461:1947'), () => navigate(mainFilters.size || mediaType !== '전체' ? 'filtered' : 'latest'));

function renderMediaTypes() {
  const container = node('461:1941');
  container.classList.add('chip-strip');
  container.replaceChildren(...['전체', '사진', '동영상'].map(type => pill(type, mediaType === type, () => {
    mediaType = type;
    renderMediaTypes();
    renderFilters();
  })));
}

const searchViews = [
  {set: mainFilters, start: '461:1977', clear: '461:1978', list: '461:1981',
    chips: '461:1989', count: '461:1988', done: '461:1994'},
  {set: draftCustom, start: '465:2009', clear: '465:2010', list: '465:2013',
    chips: '465:2021', count: '465:2020', done: '465:2026'}
];

for (const view of searchViews) {
  view.input = replaceTextField(node(view.start), {label: '해시태그 검색', width: 'calc(100% - 76px)'});
  view.rows = [...node(view.list).children].map(row => {
    const tag = label(find(row, '[data-name="해시태그 정보"] p'));
    const check = row.lastElementChild;
    check.classList.add('tag-check');
    action(row, () => {
      toggle(view.set, tag);
      if (view.set === mainFilters) renderFilters();
      else renderDraftTags();
    });
    return {row, tag, check};
  });
  view.input.addEventListener('input', renderSearchTags);
  action(node(view.clear), () => {
    view.input.value = '';
    renderSearchTags();
    view.input.focus();
  }, '검색어 지우기');
}

function renderSearchTags() {
  for (const view of searchViews) {
    const selected = [...view.set].filter(tag => tag.startsWith('#하늘') || view.set === draftCustom);
    const query = view.input.value.trim().replace(/^#/, '');
    for (const {row, tag, check} of view.rows) {
      row.hidden = !tag.includes(query);
      const isSelected = view.set.has(tag);
      check.classList.toggle('is-selected', isSelected);
      check.firstElementChild.textContent = isSelected ? '✓' : '\u200B';
      row.setAttribute('aria-pressed', String(isSelected));
    }
    showPills(node(view.chips), selected, tag => {
      view.set.delete(tag);
      if (view.set === mainFilters) renderFilters();
      else renderDraftTags();
    });
    node(view.count).textContent = `선택한 해시태그 (${selected.length})`;
    node(view.done).textContent = `선택 완료 (${selected.length})`;
  }
}

const itemSearch = replaceTextField(node('451:2643'), {label: '아이템 검색', width: 'calc(100% - 76px)'});
const itemTabs = ['451:2648', '451:2650', '451:2652', '451:2654'].map(node);
const items = ['451:2659', '451:2660', '451:2661', '451:2662'].map((id, index) => {
  const row = node(id);
  const checkbox = node(['451:2663', '451:2665', '451:2667', '451:2669'][index]);
  const title = label(find(row, '[data-name="상품 정보"] p'));
  const category = label(find(row, '[data-name="상품 정보"]').lastElementChild).split(' · ').at(-1);
  const select = () => {
    toggle(selectedItems, index);
    renderItems();
  };
  action(row, select, title);
  action(checkbox, select, `${title} 선택`);
  return {row, checkbox, title, category};
});

function renderItems() {
  const query = itemSearch.value.trim();
  let visible = 0;
  for (const [index, {row, checkbox, title, category}] of items.entries()) {
    const matches = title.includes(query) && (itemCategory === '전체' || category === itemCategory);
    row.hidden = checkbox.hidden = !matches;
    if (matches) {
      checkbox.style.top = `${18.2 + 66 * visible}px`;
      visible++;
    }
    const selected = selectedItems.has(index);
    checkbox.classList.toggle('selected-item', selected);
    checkbox.classList.toggle('clear-item', !selected);
    checkbox.firstElementChild.textContent = selected ? '✓' : '\u200B';
    row.setAttribute('aria-pressed', String(selected));
    checkbox.setAttribute('aria-pressed', String(selected));
  }
  node('451:2657').textContent = `검색 결과 ${visible}개`;
  node('451:2680').textContent = `선택한 아이템 추가 (${selectedItems.size})`;
  node('451:2679').disabled = !selectedItems.size;
  for (const tab of itemTabs) tab.setAttribute('aria-pressed', String(label(tab) === itemCategory));
}
for (const tab of itemTabs) {
  tab.classList.add('item-category-tab');
  action(tab, () => {
    itemCategory = label(tab);
    renderItems();
  });
}
itemSearch.addEventListener('input', renderItems);
action(node('451:2645'), () => {
  itemSearch.value = '';
  renderItems();
  itemSearch.focus();
}, '검색어 지우기');
action(node('451:2133'), () => navigate('items'), '사용 아이템 추가');
action(node('451:2632'), () => navigate('compose', {keepScroll: true}), '뒤로');
action(node('451:2679'), () => {
  addedItems = [...addedItems.filter(item => item.manual), ...[...selectedItems].map(index => items[index])];
  renderDraft();
  navigate('compose', {keepScroll: true});
});

const manualBrand = replaceTextField(node('461:2057'), {
  label: '브랜드명', value: '', placeholder: '브랜드명을 입력해 주세요.', width: 'calc(100% - 24px)'
});
const manualTitle = replaceTextField(node('461:2061'), {
  label: '상품명', placeholder: '상품명을 입력해 주세요.', width: 'calc(100% - 24px)'
});
const linkText = find(node('461:2064'), 'p');
const manualLink = replaceTextField(linkText, {
  label: '판매처 링크', value: '', placeholder: 'https://', type: 'url', width: 'calc(100% - 24px)'
});
const category = document.createElement('select');
category.className = node('461:2052').className + ' live-input category-field';
category.dataset.nodeId = '461:2052';
category.setAttribute('aria-label', '카테고리');
for (const name of ['스티커', '마스킹테이프', '메모지', '기타']) category.add(new Option(name, name));
node('461:2052').replaceWith(category);
node('461:2051').classList.add('input-wrap');
manualPhoto = document.createElement('input');
manualPhoto.type = 'file';
manualPhoto.accept = 'image/*';
manualPhoto.hidden = true;
app.append(manualPhoto);
const manualPhotoButton = node('461:2043');
const defaultManualPhoto = manualPhotoButton.innerHTML;
manualPhoto.addEventListener('change', () => {
  const file = manualPhoto.files[0];
  if (!file) return;
  manualPhotoUrl = URL.createObjectURL(file);
  manualPhotoButton.replaceChildren(createMedia({url: manualPhotoUrl}, 'size-full object-cover'));
});
action(manualPhotoButton, () => manualPhoto.click(), '상품 사진 추가');
action(node('451:2675'), () => {
  manualBrand.value = '';
  manualTitle.value = '꽃 모양 스티커';
  manualLink.value = '';
  manualPhoto.value = '';
  manualPhotoUrl = '';
  manualPhotoButton.innerHTML = defaultManualPhoto;
  category.selectedIndex = 0;
  openOverlay('manual');
}, '직접 입력');
action(node('461:2070'), () => {
  if (!manualLink.checkValidity()) return manualLink.reportValidity();
  addedItems.push({manual: true, title: manualTitle.value.trim() || '정보 미상',
    brand: manualBrand.value.trim(), category: category.value, link: manualLink.value, photo: manualPhotoUrl});
  renderDraft();
  navigate('compose', {keepScroll: true});
});

renderFilters();
renderDraftTags();
renderMediaTypes();
renderItems();
renderDraft();
refreshSaved();
views.splash.hidden = false;
window.setTimeout(() => {
  views.latest.classList.add('splash-fade');
  navigate('latest');
  window.setTimeout(() => views.latest.classList.remove('splash-fade'), 300);
}, 1200);
