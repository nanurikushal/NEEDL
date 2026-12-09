const CLIENT = '95cb976ceecb413b85f8d7b3e7c8855f';
const REDIRECT_URIS = [
  'https://needl-music.netlify.app/',
  'https://needl.nanuri-kushal-19.workers.dev/',
];
const REDIRECT = REDIRECT_URIS.find(uri => new URL(uri).origin === location.origin);
const SESSION = 'needl.spotify.tokens';
const LOGIN = 'needl.spotify.login';
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative';
const API = 'https://api.spotify.com/v1/';

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}
async function tokenRequest(params) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method:'POST', body:new URLSearchParams({client_id:CLIENT,...params})
  });
  if (!response.ok) throw Error('Spotify sign-in expired or was rejected. Connect Spotify again.');
  return response.json();
}
function apiUrl(path) {
  const url = new URL(path,API);
  if (url.origin !== 'https://api.spotify.com' || !url.pathname.startsWith('/v1/')) throw Error('Invalid Spotify API address.');
  return url;
}
export class SpotifySession {
  constructor() {
    this.tokens = read(SESSION);
    this.generation = 0;
    this.player = null;
  }
  async authorize() {
    if (!REDIRECT) throw Error('Connect Spotify from the registered NEEDL site on Netlify or Cloudflare.');
    const verifier = encode(crypto.getRandomValues(new Uint8Array(64)));
    const state = encode(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    sessionStorage.setItem(LOGIN,JSON.stringify({state,verifier,created:Date.now()}));
    const params = new URLSearchParams({client_id:CLIENT,response_type:'code',redirect_uri:REDIRECT,
      code_challenge_method:'S256',code_challenge:challenge,state,scope:SCOPES});
    location.assign('https://accounts.spotify.com/authorize?'+params);
  }
  async complete(url) {
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');
    if (!code && !error) return;
    history.replaceState(null,'','/?source=spotify');
    const login = read(LOGIN);
    sessionStorage.removeItem(LOGIN);
    if (!login || login.state !== url.searchParams.get('state') || Date.now()-login.created>900000) {
      throw Error('Spotify sign-in could not be verified. Connect Spotify again.');
    }
    if (error) throw Error('Spotify access was declined.');
    this.save(await tokenRequest({grant_type:'authorization_code',code,redirect_uri:REDIRECT,code_verifier:login.verifier}));
  }
  save(result) {
    this.tokens = {...result,refresh_token:result.refresh_token || this.tokens?.refresh_token,
      expires:Date.now()+result.expires_in*1000};
    sessionStorage.setItem(SESSION,JSON.stringify(this.tokens));
  }
  disconnect() {
    this.generation++;
    this.player?.disconnect();
    this.player = this.tokens = this.refresh = this.device = null;
    sessionStorage.removeItem(SESSION);
    sessionStorage.removeItem(LOGIN);
  }
  async access(force=false) {
    if (!force && this.tokens?.expires > Date.now()+30000) return this.tokens.access_token;
    if (!this.tokens?.refresh_token) throw Error('Connect Spotify to continue.');
    if (!this.refresh) {
      const generation = this.generation;
      this.refresh = tokenRequest({grant_type:'refresh_token',refresh_token:this.tokens.refresh_token})
        .then(result => {
          if (generation !== this.generation) throw Error('Spotify disconnected.');
          this.save(result);
          return this.tokens.access_token;
        }).finally(()=>{if (generation === this.generation) this.refresh=null});
    }
    return this.refresh;
  }
  async api(path,options={},retry=true) {
    const url=apiUrl(path);
    if (this.retryAfter > Date.now()) throw Error('Spotify is temporarily rate-limited. Try again later.');
    const headers={Authorization:'Bearer '+await this.access()};
    if (options.body) headers['Content-Type']='application/json';
    const response=await fetch(url,{...options,headers});
    if (response.status===401 && retry) {
      await this.access(true);
      return this.api(path,options,false);
    }
    if (response.status===429) {
      this.retryAfter=Date.now()+1000*(Number(response.headers.get('Retry-After')) || 30);
      throw Error('Spotify is temporarily rate-limited. Try again later.');
    }
    if (response.status===403) throw Error('Spotify denied access. Check Premium, User Management, or playlist ownership.');
    if (response.status===404) throw Error('Spotify could not find the track, playlist, or active player.');
    if (!response.ok) throw Error('Spotify request failed ('+response.status+').');
    if (response.status===204) return null;
    const value=await response.text();
    return value ? JSON.parse(value) : null;
  }
  async openPlayer(onState,onStatus) {
    if (!window.Spotify?.Player) await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      const timeout=setTimeout(()=>reject(Error('Spotify player did not load.')),12000);
      window.onSpotifyWebPlaybackSDKReady=()=>{clearTimeout(timeout);resolve()};
      script.onerror=()=>{clearTimeout(timeout);reject(Error('Spotify player could not load.'))};
      script.src='https://sdk.scdn.co/spotify-player.js';
      document.head.append(script);
    });
    const player=new window.Spotify.Player({
      name:'NEEDL',getOAuthToken:callback=>this.access().then(callback).catch(error=>onStatus(error.message))
    });
    this.player=player;
    player.addListener('ready',({device_id})=>{this.device=device_id;onStatus('')});
    player.addListener('not_ready',()=>{this.device=null;onState(null);onStatus('Spotify player is offline.')});
    player.addListener('player_state_changed',onState);
    for(const event of ['initialization_error','authentication_error','account_error','playback_error','autoplay_failed']){
      player.addListener(event,()=>onStatus({
        initialization_error:'Spotify playback is unavailable in this browser. Open the track in Spotify.',
        authentication_error:'Spotify sign-in expired. Disconnect and connect again.',
        account_error:'In-browser playback requires an eligible Spotify Premium account.',
        playback_error:'Spotify playback failed. Try another track or open it in Spotify.',
        autoplay_failed:'Tap Play to allow Spotify audio on this device.'
      }[event]));
    }
    if (!await player.connect()) throw Error('Spotify playback is unavailable. You can still browse and open songs in Spotify.');
  }
  async start(uri) {
    if (!this.device) throw Error('The Spotify player is not ready. Try again or open the song in Spotify.');
    await this.player.activateElement();
    return this.api('me/player/play?device_id='+encodeURIComponent(this.device),{
      method:'PUT',body:JSON.stringify({uris:[uri]})
    });
  }
  async enqueue(uri) {
    const args=new URLSearchParams({uri});
    if (this.device) args.set('device_id',this.device);
    return this.api('me/player/queue?'+args,{method:'POST'});
  }
}
export function spotifyTrack(track) {
  if (!/^spotify:track:[A-Za-z0-9]+$/.test(track?.uri || '') || track.is_local) return null;
  return {uri:track.uri,title:track.name,artist:track.artists?.map(a=>a.name).join(', ') || '',
    art:track.album?.images?.[0]?.url,link:'https://open.spotify.com/track/'+track.uri.split(':')[2]};
}


const LOGO='https://developer-assets.spotifycdn.com/images/guidelines/design/full-logo-framed.svg';
export async function mountSpotify() {
  const spotify=new SpotifySession();
  const player=document.querySelector('.player');
  const library=player.querySelector('.library');
  const queue=player.querySelector('.queue-panel');
  const body=library.querySelector('.library-body');
  const tabs=[...library.querySelectorAll('nav button')];
  const opener=player.querySelector('.shelf-button:not(.finish-button)');
  const queueButton=player.querySelector('.queue-button');
  const toggle=player.querySelector('.toggle');
  const next=player.querySelector('.next');
  const prev=player.querySelector('.previous');
  const status=player.querySelector('[role=status]');
  const title=player.querySelector('h1');
  const artist=player.querySelector('.artist');
  const source=player.querySelector('.source-row');
  const slider=document.createElement('input');
  slider.type='range';
  slider.min=0;
  slider.step=1000;
  slider.disabled=true;
  slider.setAttribute('aria-label','Spotify playback position');
  source.after(slider);
  const art=document.createElement('img');
  art.className='spotify-cover';
  art.alt='';
  art.hidden=true;
  player.querySelector('.deck').append(art);
  player.classList.add('spotify-mode');
  player.dataset.track='spotify';
  player.querySelector('.record').inert=true;
  player.querySelector('.arm').inert=true;
  title.textContent='Spotify';
  artist.textContent='';
  const mark=()=> {
    const img=document.createElement('img');
    img.className='spotify-logo';
    img.src=LOGO;
    img.alt='Spotify';
    return img;
  };
  const sourceLink=document.createElement('a');
  sourceLink.href='https://open.spotify.com/';
  sourceLink.target='_blank';
  sourceLink.rel='noopener';
  sourceLink.setAttribute('aria-label','Open in Spotify');
  sourceLink.append(mark());
  source.replaceChildren(sourceLink);
  library.querySelector('header h2').after(mark());
  queue.querySelector('header h2').after(mark());
  const preface=queue.querySelector('.collection-action');
  preface.textContent='Find songs';
  let selected=null;
  let playlists=null;
  let state=null;
  let synced=0;
  let sliding=false;
  let revision=0;
  let activeTab=1;
  let ready=false;

  function button(label, fn) {
    const el=document.createElement('button');
    el.type='button';
    el.textContent=label;
    el.onclick=fn;
    return el;
  }
  function message(root,value) {
    const p=document.createElement('p');
    p.textContent=value;
    root.append(p);
  }
  function row(track,root,actions=false) {
    const item=document.createElement('div');
    item.className='spotify-row';
    const link=document.createElement('a');
    link.href=track.link;
    link.target='_blank';
    link.rel='noopener';
    link.textContent=[track.title,track.artist].filter(Boolean).join(' · ');
    item.append(link);
    if (actions) {
      item.append(button('Play',()=>perform(()=>spotify.start(track.uri),root)),button('+ Queue',()=>perform(async()=>{
        await spotify.enqueue(track.uri);
        status.textContent='Added to Spotify queue.';
        message(root,'Added to Spotify queue.');
      },root)));
    }
    root.append(item);
  }
  async function perform(action,root) {
    try { await action(); } catch(error) {
      status.textContent=error.message;
      if(root?.isConnected) message(root,error.message);
    }
  }
  function controls() {
    const paused=state?.paused ?? true;
    toggle.querySelector('.caption').textContent=paused?'PLAY':'PAUSE';
    toggle.setAttribute('aria-label',paused?'Play Spotify':'Pause Spotify');
    toggle.disabled=!ready || !state || Boolean(paused?state.disallows?.resuming:state.disallows?.pausing);
    next.disabled=!ready || !state || Boolean(state.disallows?.skipping_next);
    prev.disabled=!ready || !state || Boolean(state.disallows?.skipping_prev);
    slider.disabled=!ready || !state || Boolean(state.disallows?.seeking);
  }
  function update(value) {
    state=value;
    synced=performance.now();
    const track=spotifyTrack(value?.track_window?.current_track);
    title.textContent=track?.title || 'Spotify';
    title.title=title.textContent;
    artist.textContent=track?.artist || '';
    artist.title=artist.textContent;
    art.hidden=!track?.art;
    if(track?.art && art.getAttribute('src')!==track.art) art.src=track.art;
    if(!track?.art) art.removeAttribute('src');
    sourceLink.href=track?.link || 'https://open.spotify.com/';
    slider.max=value?.duration || 0;
    if(!sliding) slider.value=value?.position || 0;
    controls();
  }
  function bindControl(button, run) {
    button.addEventListener('click',event=>{
      event.stopImmediatePropagation();
      void perform(run);
    },true);
  }
  bindControl(toggle,async()=>{await spotify.player.activateElement();await spotify.player.togglePlay()});
  bindControl(next,()=>spotify.player.nextTrack());
  bindControl(prev,()=>spotify.player.previousTrack());
  slider.oninput=()=>{sliding=true};
  slider.onblur=()=>{sliding=false};
  slider.onchange=()=>perform(async()=>{
    const target=Number(slider.value);
    sliding=false;
    await spotify.player.seek(target);
    if(state) update({...state,position:target});
  });
  setInterval(()=>{
    if (!state || state.paused || sliding || document.hidden) return;
    slider.value=Math.min(state.duration,state.position+performance.now()-synced);
  },500);

  function open(dialog,trigger) {
    if (!dialog.open) dialog.show();
    for(const node of player.children) if(node!==dialog) node.inert=true;
    dialog.onclose=()=>{
      revision++;
      if (library.open || queue.open) return;
      for(const node of player.children) node.inert=false;
      trigger.focus();
    };
    dialog.onkeydown=event=>{if(event.key==='Escape') dialog.close()};
    dialog.querySelector('.exit,.cover-close').onclick=()=>dialog.close();
  }
  async function showQueue() {
    const list=queue.querySelector('.queue-list');
    list.textContent='Loading Spotify queue…';
    try {
      const data=await spotify.api('me/player/queue');
      if (!queue.open) return;
      list.replaceChildren();
      const current=spotifyTrack(data?.currently_playing);
      if(current) row(current,list);
      const upcoming=(data?.queue || []).map(spotifyTrack).filter(Boolean);
      message(list,upcoming.length?'Up next':'No upcoming Spotify tracks.');
      upcoming.slice(0,20).forEach(track=>row(track,list));
    } catch(error) { list.textContent=error.message; }
  }
  queueButton.onclick=()=>{open(queue,queueButton);void showQueue()};
  preface.onclick=()=>{queue.close();open(library,opener);show(2)};
  opener.onclick=()=>{open(library,opener);show(activeTab)};
  tabs.forEach((tab,i)=>tab.onclick=()=>show(i));
  function show(i) {
    activeTab=i;
    const id=++revision;
    tabs.forEach((tab,n)=>tab.setAttribute('aria-pressed',String(i===n)));
    body.replaceChildren();
    if(!spotify.tokens) {
      body.append(button('Connect Spotify',()=>perform(()=>spotify.authorize(),body)));
      body.append(button('Back to NEEDL',()=>location.replace('/')));
      if(status.textContent) message(body,status.textContent);
      return;
    }
    if(i===0) {
      if(!selected) return message(body,'Choose a Spotify playlist to see its tracks.');
      message(body,selected.name);
      selected.tracks.forEach(track=>row(track,body,true));
      if(selected.next) body.append(button('More tracks',async()=>{
        await perform(async()=>{
          const page=await spotify.api(selected.next);
          if(id!==revision) return;
          selected={...selected,tracks:page.items.map(item=>spotifyTrack(item.item ?? item.track)).filter(Boolean),next:page.next};
          show(0);
        },body);
      }));
    } else if(i===1) {
      body.append(button('Disconnect Spotify',()=>{
        spotify.disconnect();
        location.replace('/');
      }));
      const list=document.createElement('div');
      body.append(list);
      perform(async()=>{
        playlists ??= await spotify.api('me/playlists?limit=20');
        if(id!==revision) return;
        if(!playlists.items.length) message(list,'No Spotify playlists found.');
        playlists.items.forEach(playlist=>list.append(button(playlist.name,()=>perform(async()=>{
          const page=await spotify.api('playlists/'+encodeURIComponent(playlist.id)+'/items?limit=20');
          if(id!==revision) return;
          selected={name:playlist.name,tracks:page.items.map(item=>spotifyTrack(item.item ?? item.track)).filter(Boolean),next:page.next};
          show(0);
        },list))));
        if(playlists.next) list.append(button('More playlists',()=>perform(async()=>{
          playlists=await spotify.api(playlists.next);
          if(id===revision) show(1);
        },list)));
      },list);
    } else {
      const form=document.createElement('form');
      const term=document.createElement('input');
      term.type='search';
      term.placeholder='Search Spotify';
      term.setAttribute('aria-label','Search Spotify');
      const submit=button('Search');
      submit.type='submit';
      const results=document.createElement('div');
      body.append(form,results);
      form.append(term,submit);
      let request=0;
      form.onsubmit=event=>{
        event.preventDefault();
        const q=term.value.trim();
        if(!q) return;
        const current=++request;
        results.replaceChildren();
        perform(async()=>{
          const page=await spotify.api('search?'+new URLSearchParams({q,type:'track',limit:'10'}));
          if(id!==revision || request!==current) return;
          const tracks=page.tracks.items.map(spotifyTrack).filter(Boolean);
          if(!tracks.length) message(results,'No tracks found.');
          tracks.forEach(track=>row(track,results,true));
        },results);
      };
    }
  }
  controls();
  try {
    await spotify.complete(new URL(location.href));
    if(spotify.tokens) {
      void perform(()=>spotify.openPlayer(update,value=>{
        ready=Boolean(spotify.device);
        status.textContent=value;
        controls();
      }));
    }
  } catch(error) {status.textContent=error.message}
  open(library,opener);
  show(1);
}
