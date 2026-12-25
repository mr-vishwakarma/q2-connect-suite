import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useSmoothScroll } from "@/lib/smoothScroll";

const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  const { scrollTo } = useSmoothScroll();

  useEffect(() => {
    // Allow hash links (e.g. /#platform, /hostel-management-system#rooms) to land on their target
    if (hash) return;
    scrollTo(0, { immediate: true });
  }, [pathname, hash, scrollTo]);

  return null;
};

export default ScrollToTop;
