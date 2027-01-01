/* Lightweight public football stories, talent spotlights and external video links. */
(function(){
  var db=window.slfaDb,box=document.getElementById('videoList'),nav=document.querySelector('[data-tab="videos"]');
  if(!db||!box||!nav)return;
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function safe(v){try{var u=new URL(v);return u.protocol==='https:'?u.href:'';}catch(e){return '';}}
  var sessionKey='',MEDIA_PAGE_SIZE=4;
  var mediaVisible={STORIES:4,GALLERY:4,VIDEO:4,INTERVIEW:4,MATCH_REPORT:4};
  try{sessionKey=localStorage.getItem('slfa_media_session')||'';if(!sessionKey){sessionKey=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(16)+'-'+Math.random().toString(16).slice(2)+'-'+Math.random().toString(16).slice(2));localStorage.setItem('slfa_media_session',sessionKey);}}catch(e){sessionKey=Date.now().toString(16)+'-'+Math.random().toString(16).slice(2)+'-'+Math.random().toString(16).slice(2);}
  function track(id,type){if(!db||!sessionKey)return;db.from('media_engagement').insert({media_post_id:id,event_type:type,session_key:sessionKey}).then(function(){});}
  function shareUrl(p){return location.href.split('#')[0]+'#media-'+encodeURIComponent(p.id);}
  function reportMarkup(p){
    var r=p.media_metadata&&p.media_metadata.report;if(!r)return '';
    if(typeof r==='string')return '<div class="pm-report">'+esc(r)+'</div>';
    var labels=[['summary','Match summary'],['key_moments','Key moments'],['lineups','Recorded team line-ups'],['player_of_the_match','Player of the match'],['manager_comments','Manager comments'],['analysis','Post-match analysis']];
    return '<div class="pm-report">'+labels.filter(function(x){return r[x[0]];}).map(function(x){return '<section><strong>'+x[1]+'</strong><p>'+esc(r[x[0]])+'</p></section>';}).join('')+'</div>';
  }
  function videoMarkup(p){
    var u=safe(p.video_url);if(!u)return '';
    return '<a class="pm-watch" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer" data-video-click="'+esc(p.id)+'">Open highlight on source platform ↗</a>';
  }
  function playerProfileMarkup(p){
    var raw=p.media_metadata&&p.media_metadata.public_player_id,id=String(raw==null?'':raw).trim();
    if(!/^[1-9]\\d*$/.test(id))return '';
    var playerUrl=new URL(location.href);playerUrl.searchParams.set('player',id);playerUrl.hash='players';
    return '<a class="pm-spotlight-profile" href="'+esc(playerUrl.href)+'">View approved public player profile</a>';
  }
  function card(p,type){
    var imgs=(Array.isArray(p.gallery_urls)?p.gallery_urls:[]).map(safe).filter(Boolean).slice(0,4);
    var cover=safe(p.image_url);if(cover&&imgs.indexOf(cover)<0)imgs.unshift(cover);
    var gallery=imgs.length?'<div class="pm-gallery">'+imgs.map(function(u){return '<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer"><img loading="lazy" decoding="async" src="'+esc(u)+'" alt="'+esc(p.title)+' photograph"></a>';}).join('')+'</div>':'';
    var video=videoMarkup(p),match=p.match_details;
    var fixture=match?'<div class="pm-fixture">'+esc(match.home_team)+' '+(match.home_score==null?'v':' '+match.home_score+'–'+match.away_score+' ')+esc(match.away_team)+'<small>'+esc(p.competition_name||'Competition')+' · '+esc(match.match_date?new Date(match.match_date).toLocaleDateString():'')+(match.venue?' · '+esc(match.venue):'')+'</small></div>':'';
    var share='<div class="pm-share"><button type="button" data-share="'+esc(p.id)+'">Share</button><a target="_blank" rel="noopener noreferrer" href="https://wa.me/?text='+encodeURIComponent(p.title+' '+shareUrl(p))+'" data-share="'+esc(p.id)+'">WhatsApp</a><a target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(shareUrl(p))+'" data-share="'+esc(p.id)+'">Facebook</a></div>';
    var tag=type==='STORIES'?'CLUB & COMPETITION STORY':type.replace('_',' ');
    var body='<div class="pm-card-body"><span class="pm-tag">'+esc(tag)+' · '+esc(p.published_at?new Date(p.published_at).toLocaleDateString():'')+'</span><h4>'+esc(p.title)+'</h4>'+fixture+(p.interviewee?'<p>Featuring '+esc(p.interviewee)+'</p>':'')+(p.body?'<p>'+esc(p.body)+'</p>':'')+reportMarkup(p)+(type==='INTERVIEW'?playerProfileMarkup(p):'')+video+share+'</div>';
    var visual='';
    if(type==='VIDEO'||type==='INTERVIEW'){
      visual=cover?'<a class="pm-poster" href="'+esc(safe(p.video_url)||'#')+'" '+(safe(p.video_url)?'target="_blank" rel="noopener noreferrer" data-video-click="'+esc(p.id)+'"':'')+'><img loading="lazy" decoding="async" src="'+esc(cover)+'" alt="'+esc(p.title)+' thumbnail"><span>Open external media ↗</span></a>':(type==='INTERVIEW'?gallery:'');
    }else visual=gallery||(cover?'<img loading="lazy" decoding="async" src="'+esc(cover)+'" alt="'+esc(p.title)+'">':'');
    return '<article class="pm-card" id="media-'+esc(p.id)+'" data-media-id="'+esc(p.id)+'">'+visual+body+'</article>';
  }
  function wireCards(rows){
    if('IntersectionObserver' in window){var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){track(entry.target.dataset.mediaId,'IMPRESSION');observer.unobserve(entry.target);}});},{threshold:.25});rows.forEach(function(p){var el=document.getElementById('media-'+p.id);if(el)observer.observe(el);});}else rows.forEach(function(p){track(p.id,'IMPRESSION');});
    box.querySelectorAll('[data-video-click]').forEach(function(a){a.addEventListener('click',function(){track(a.dataset.videoClick,'VIDEO_CLICK');});});
    box.querySelectorAll('[data-share]').forEach(function(b){b.addEventListener('click',function(){var id=b.dataset.share,p=rows.find(function(x){return String(x.id)===String(id);});if(!p)return;track(id,'SHARE');if(b.tagName==='A')return;var u=shareUrl(p);if(navigator.share){navigator.share({title:p.title,text:p.body||'Sierra Leone domestic football',url:u}).catch(function(){});}else if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(function(){b.textContent='Link copied';}).catch(function(){window.prompt('Copy this media link',u);});}else window.prompt('Copy this media link',u);});});
    box.querySelectorAll('[data-media-tab]').forEach(function(b){b.addEventListener('click',function(){var tab=document.querySelector('[data-tab="'+b.getAttribute('data-media-tab')+'"]');if(tab)tab.click();});});
  }
  function load(){
    box.innerHTML='<div class="pm-centre"><div class="pm-empty">Loading approved football stories…</div></div>';
    db.from('media_posts').select('id,title,category,body,image_url,video_url,published_at,league_id,match_id,media_type,gallery_urls,interviewee,media_metadata').eq('status','PUBLISHED').order('published_at',{ascending:false}).limit(60).then(function(r){
      if(r.error){box.innerHTML='<div class="pm-centre"><div class="pm-empty">Football stories are temporarily unavailable. Please try again.</div></div>';return;}
      var rows=r.data||[],league='';try{league=localStorage.getItem('slfa_league')||'';}catch(e){}
      if(league)rows=rows.filter(function(p){return !p.league_id||String(p.league_id)===league;});
      var ids=rows.map(function(p){return p.match_id;}).filter(Boolean);
      var matchQuery=ids.length?db.from('matches').select('id,home_team,away_team,home_score,away_score,match_date,venue,league_id').in('id',ids):Promise.resolve({data:[]});
      Promise.all([matchQuery,db.from('leagues').select('id,name')]).then(function(all){
        var matchMap={},leagueMap={};(all[0].data||[]).forEach(function(m){matchMap[m.id]=m;});(all[1].data||[]).forEach(function(l){leagueMap[l.id]=l.name;});
        rows.forEach(function(p){p.match_details=matchMap[p.match_id]||null;p.competition_name=leagueMap[p.league_id]||'';});
        render(rows);
      });
    });
  }
  function render(rows){
    var groups={STORIES:[],GALLERY:[],VIDEO:[],INTERVIEW:[],MATCH_REPORT:[]},visibleRows=[];
    rows.forEach(function(p){var t=p.media_type||(p.category==='PHOTO'?'GALLERY':p.category==='MATCH_REPORT'?'MATCH_REPORT':p.video_url?'VIDEO':'NEWS');if(t==='NEWS')groups.STORIES.push(p);else if(groups[t])groups[t].push(p);});
    function section(title,key){
      var shown=groups[key].slice(0,mediaVisible[key]||MEDIA_PAGE_SIZE);visibleRows=visibleRows.concat(shown);
      var more=groups[key].length>shown.length?'<div class="pm-more-wrap"><small>Showing '+shown.length+' of '+groups[key].length+'</small><button type="button" class="pm-more" data-pm-more="'+key+'">Load more '+title.toLowerCase()+'</button></div>':'';
      return '<section class="pm-section"><h3>'+title+'</h3>'+(shown.length?'<div class="pm-grid">'+shown.map(function(p){return card(p,key);}).join('')+'</div>'+more:'<div class="pm-empty">No '+title.toLowerCase()+' published yet.</div>')+'</section>';
    }
    box.innerHTML='<div class="pm-centre"><header class="pm-hero"><small>SIERRA LEONE · DOMESTIC FOOTBALL</small><h2>Football Visibility &amp; Talent Spotlight</h2><p>Discover local players, explore club stories and follow domestic football. Compressed photography, text-first coverage and external video links keep data use low.</p><div class="pm-discovery-actions"><button type="button" data-media-tab="teams">Explore clubs</button><button type="button" data-media-tab="players">Discover approved players</button></div></header>'+section('Club & competition stories','STORIES')+section('Match photo galleries','GALLERY')+section('External video highlights','VIDEO')+section('Player & coach spotlights','INTERVIEW')+section('Professional match reports','MATCH_REPORT')+'</div>';
    box.querySelectorAll('[data-pm-more]').forEach(function(button){button.addEventListener('click',function(){var key=button.getAttribute('data-pm-more');mediaVisible[key]=(mediaVisible[key]||MEDIA_PAGE_SIZE)+MEDIA_PAGE_SIZE;render(rows);});});
    wireCards(visibleRows);
    if(location.hash&&location.hash.indexOf('#media-')===0){var target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target)setTimeout(function(){target.scrollIntoView({behavior:'smooth',block:'start'});},180);}
  }
  window.slfaPremiumMediaLoad=load;
  document.addEventListener('slfa:league-change',function(){if(!box.hidden)load();});
  window.addEventListener('online',function(){if(!box.hidden)load();});
})();