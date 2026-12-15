(() => {
  const t = (key, options) => window.partyhubI18n?.t(key, options) ?? key;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const validId = person => /^\d+$/.test(String(person?.id ?? '')) && Number(person.id) > 0;
  const personName = person => person?.name || person?.displayName || person?.handle || person?.distinctName || t('common.social.member');
  const avatar = person => `<img class="social-avatar" src="${validId(person) ? `/api/users/${encodeURIComponent(person.id)}/profile-picture?variant=preview` : '/images/default_profile-picture.svg'}" alt="" loading="lazy" data-social-avatar>`;
  const link = person => validId(person) ? `/profile/profile.html?id=${encodeURIComponent(person.id)}` : null;
  const identity = person => link(person) ? `<a class="social-person" href="${link(person)}">${avatar(person)}<span>${escape(personName(person))}</span></a>` : `<span class="social-person">${avatar(person)}<span>${escape(personName(person))}</span></span>`;
  function summary(party) {
    const social = party?.discoverySocial;
    const host = social?.host ?? party?.host_user ?? null;
    const friends = Array.isArray(social?.friends) ? social.friends.filter(validId) : [];
    const count = Math.max(friends.length, Number(social?.friendCount) || 0);
    return {host, friends, count};
  }
  // Names the friends instead of "1 friend is going", e.g. "Anna is attending", "Anna and Ben are
  // attending", "Anna, Ben and 2 others are attending". Names are passed raw and the finished
  // sentence is encoded, so neither names nor translations can add markup.
  function attendingCaption(friends, count) {
    const [first, second] = friends.slice(0, 2).map(personName);
    const others = count - (second !== undefined ? 2 : first !== undefined ? 1 : 0);
    let text;
    if (first === undefined) text = t('common.social.friendsAttending', { count });
    else if (count === 1) text = t('common.social.oneAttending', { name: first });
    else if (count === 2 && second !== undefined) text = t('common.social.twoAttending', { first, second });
    else if (second === undefined) text = t('common.social.oneAndOthersAttending', { name: first, count: others });
    else text = t('common.social.twoAndOthersAttending', { first, second, count: others });
    return escape(text);
  }
  function html(party) {
    const {host,friends,count} = summary(party);
    if (!host && !count) return '';
    return `<div class="party-social">
      ${host ? `<div class="social-host"><span class="social-caption">${escape(t('common.social.hostedBy'))}</span>${identity(host)}</div>` : ''}
      ${count ? `<div class="social-friends"><span class="social-caption">${attendingCaption(friends, count)}</span><div class="social-friend-list">${friends.map(identity).join('')}${count > friends.length ? `<span class="social-more">${escape(t('common.social.more', { count: count - friends.length }))}</span>` : ''}</div></div>` : ''}
    </div>`;
  }
  function pinHtml(party) {
    const {friends,count} = summary(party);
    if (!count) return '';
    const shown = friends.slice(0,2);
    return `<span class="pin-friends" aria-hidden="true">${shown.map(avatar).join('')}<span>${count}</span></span>`;
  }
  // Image failures must not erase identity or leave broken image icons.
  document.addEventListener('error', event => {
    const image = event.target;
    if (image?.matches?.('img[data-social-avatar]') && !image.dataset.socialFallback) {
      image.dataset.socialFallback = 'true';
      image.src = '/images/default_profile-picture.svg';
    }
  }, true);
  window.partySocial = {html,pinHtml,summary,attendingCaption};
})();
