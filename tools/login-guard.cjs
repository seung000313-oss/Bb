'use strict';
// 편집 키 무차별 대입 방지: 같은 접속 주소에서 5번 틀리면 잠시 잠근다.
function createLoginGuard({max=5,lockMs=15*60*1000,now=()=>Date.now(),limit=1000}={}){
  const fails=new Map();
  const entry=id=>{const e=fails.get(id);if(e&&e.until&&e.until<=now()){fails.delete(id);return null}return e||null};
  return{
    // 잠겨 있으면 남은 시간(ms), 아니면 0
    locked(id){const e=entry(id);return e&&e.until?e.until-now():0},
    fail(id){const e=entry(id)||{n:0,until:0};e.n++;if(e.n>=max)e.until=now()+lockMs;
      fails.delete(id);fails.set(id,e);if(fails.size>limit)fails.delete(fails.keys().next().value);return e.n},
    success(id){fails.delete(id)}
  };
}
module.exports={createLoginGuard};
