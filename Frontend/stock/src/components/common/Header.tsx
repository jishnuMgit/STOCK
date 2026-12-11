import { useNavigate } from "react-router-dom";
import CloseButton from "./CloseButton";


// onClose: what the X does instead of leaving the page (a window on top of a page, e.g. the Print Preview). Without it the X goes home
const Header = ({ Name, onClose }: { Name: string; onClose?: () => void }) => {
  const navigate = useNavigate();

  return (
    <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
      <h1 data-message-title className="ml-2.5 text-[17px] font-semibold">
        {Name}
      </h1>

      <div className="ml-auto">
        <CloseButton onClose={onClose ?? (() => navigate("/"))} />
      </div>
    </header>
  );
};

export default Header;