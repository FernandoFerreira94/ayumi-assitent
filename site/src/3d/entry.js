import temas from "../temas.json";
import * as M from "./m3d.js";
import { scenes } from "./scenes3d.js";
// m3d.js lê TH só ao montar cada mascote, depois de o pacote inteiro carregar.
window.TH = temas;
window.M3 = { ...M, scenes };
