export function createListScrollMemory() {
  let key='',position=0;
  return {
    changeSearch(next:string) {if(next!==key){key=next;position=0;}},
    save(next:number,visible:boolean) {if(visible)position=next;},
    read:()=>position,
  };
}
