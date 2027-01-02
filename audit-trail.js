(function(){
  var db=window.supabase.createClient(window.SLFA_CONFIG.supabaseUrl,window.SLFA_CONFIG.supabasePublishableKey);
  var rows=[];
  function $(id){return document.getElementById(id);}
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function say(s){$('auditStatus').textContent=s;}
  function load(){
    say('Loading audit records…');
    db.rpc('developer_audit_feed',{p_days:Number($('auditDays').value)||90,p_limit:500}).then(function(r){
      if(r.error){rows=[];render();say('Audit records could not be loaded. Access or database permissions may need review.');return;}
      rows=Array.isArray(r.data)?r.data:[];
      var areas=Array.from(new Set(rows.map(function(x){return x.area||'Other';}))).sort();
      var selected=$('auditArea').value;
      $('auditArea').innerHTML='<option value="">All categories</option>'+areas.map(function(a){return '<option value="'+esc(a)+'">'+esc(a)+'</option>';}).join('');
      if(areas.indexOf(selected)>=0)$('auditArea').value=selected;
      render();say('Audit records refreshed · '+new Date().toLocaleTimeString());
    }).catch(function(){rows=[];render();say('Audit service is temporarily unavailable.');});
  }
  function filtered(){
    var area=$('auditArea').value, q=$('auditSearch').value.trim().toLowerCase();
    return rows.filter(function(x){
      if(area&&x.area!==area)return false;
      return !q||[x.area,x.actor,x.action,x.summary,x.reason].join(' ').toLowerCase().indexOf(q)>=0;
    });
  }
  function render(){
    var list=filtered();$('auditCount').textContent=list.length.toLocaleString();
    $('auditRecords').innerHTML=list.length?list.map(function(x){
      var d=new Date(x.at),when=isNaN(d.getTime())?'Unknown date':d.toLocaleString('en-GB',{timeZone:'Africa/Freetown',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
      return '<details class="audit-item"><summary><span class="audit-area">'+esc(x.area)+'</span><strong>'+esc(x.action)+'</strong><time>'+esc(when)+'</time></summary><div class="audit-item-body"><p class="audit-summary-text">'+esc(x.summary||'No additional details')+'</p><div class="audit-actor">Recorded by <strong>'+esc(x.actor||'Unknown')+'</strong></div>'+(x.reason?'<p class="audit-reason"><b>Reason:</b> '+esc(x.reason)+'</p>':'')+'</div></details>';
    }).join(''):'<div class="audit-empty">No audit entries match the selected filters.</div>';
  }
  function csv(){
    var data=filtered(),cols=['at','area','actor','action','summary','reason'];
    function cell(v){var s=String(v==null?'':v);return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
    var body=[cols.join(',')].concat(data.map(function(x){return cols.map(function(k){return cell(x[k]);}).join(',');})).join('\r\n');
    var blob=new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download='slfa-audit-trail-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
  }
  db.auth.getUser().then(function(u){
    if(!u.data||!u.data.user){$('auditAccess').textContent='Sign in with your Developer account to access the audit trail.';return;}
    return db.from('user_profiles').select('system_role,status').eq('id',u.data.user.id).maybeSingle().then(function(p){
      var role=String(p.data&&p.data.system_role||'').toUpperCase();
      if(!p.data||String(p.data.status).toLowerCase()!=='active'||['DEVELOPER','SUPER_ADMIN','LEAGUE_ADMIN'].indexOf(role)<0){
        $('auditAccess').textContent='Access denied. This panel is restricted to active Developer and Super Admin accounts.';return;
      }
      $('auditAccess').hidden=true;$('auditWorkspace').hidden=false;load();
    });
  }).catch(function(){$('auditAccess').textContent='Could not verify your account. Return to the Developer Panel and sign in again.';});
  $('auditRefresh').addEventListener('click',load);
  $('auditDays').addEventListener('change',load);
  $('auditArea').addEventListener('change',render);
  $('auditSearch').addEventListener('input',render);
  $('auditExport').addEventListener('click',csv);
})();