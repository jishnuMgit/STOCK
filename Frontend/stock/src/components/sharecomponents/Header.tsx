import { useNavigate } from "react-router-dom";
import CloseButton from "../common/CloseButton";
import { useCloseWindow } from "../Mdi/WindowContext";

const Header = ({ Name }: { Name: string }) => {
  const navigate = useNavigate();
  const closeWindow = useCloseWindow(() => navigate("/"));

  return (
    <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
      <h1 className="ml-[10px] text-[17px] font-semibold">
        {Name}
      </h1>

      <div className="ml-auto">
        <CloseButton onClose={closeWindow} />
      </div>
    </header>
  );
};

export default Header;