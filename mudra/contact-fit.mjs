// Keep a tight gesture tight. This is a visual-fit check, in addition to
// the existing mesh intersection check, not a prohibition on skin contact.
export function compactFitCheck(original, candidate) {
  const finite = xs => xs.length > 0 && xs.every(Number.isFinite);
  const mean = xs => xs.reduce((s,v)=>s+v,0)/xs.length;
  if (!finite(original.palm) || !finite(candidate.palm) ||
      !finite(original.shaft) || !finite(candidate.shaft) ||
      original.palm.length !== candidate.palm.length ||
      original.shaft.length !== candidate.shaft.length) return false;
  // A palm seam initially touching should not acquire an obvious air gap.
  if (mean(candidate.palm) > Math.max(.018,mean(original.palm)+.01) ||
      candidate.palm.some((gap,j)=>gap>Math.max(.032,original.palm[j]+.018))) return false;
  // Do not reward tip-only contact that opens the previously close shafts.
  if (mean(candidate.shaft)>mean(original.shaft)+.007 ||
      candidate.shaft.some((gap,j)=>gap>original.shaft[j]+.021)) return false;
  return true;
}
