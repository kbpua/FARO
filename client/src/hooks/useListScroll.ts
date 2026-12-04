import {useLayoutEffect,useRef} from 'react';
import {createListScrollMemory} from '../utils/listScrollMemory';
// Keep list rows mounted; save only user scrolls while visible and restore on reveal.
export function useListScroll(visible:boolean,searchKey:string) {
  const ref=useRef<HTMLDivElement>(null),memory=useRef(createListScrollMemory());
  useLayoutEffect(()=>{
    memory.current.changeSearch(searchKey);
    if(visible&&ref.current)ref.current.scrollTop=memory.current.read();
  },[visible,searchKey]);
  return {ref,onScroll:()=>{if(ref.current)memory.current.save(ref.current.scrollTop,visible);}};
}
