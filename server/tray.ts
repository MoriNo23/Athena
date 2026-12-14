import { execFile } from "node:child_process";

/**
 * Bandeja de sistema (StatusNotifierItem) para el servidor en Linux.
 *
 * El host lo lee por D-Bus: Plasma/KWin y demás escritorios con watcher
 * SNI muestran el icono; GNOME sin extensión lo oculta y no pasa nada.
 * Todo es best-effort como el aviso de escritorio: sin bus, sin watcher
 * o sin el módulo, el servidor arranca igual. ATHENA_TRAY=0 lo apaga.
 *
 * El icono usa el tema del sistema ('athena', el que instalan el .deb y
 * el AppImage); sin él instalado, el host muestra un genérico.
 */

export type AccionMenu = "abrir" | "salir";

const ID_ABRIR = 1;
const ID_SALIR = 3;

export function accionMenu(id: number): AccionMenu | null {
  if (id === ID_ABRIR) return "abrir";
  if (id === ID_SALIR) return "salir";
  return null;
}

type VariantePlana = { signature: string; value: unknown };
type NodoMenu = [number, Record<string, VariantePlana>, NodoMenu[]];

function propsDe(id: number, nombres: string[]): Record<string, VariantePlana> {
  const todas: Record<string, VariantePlana> = {};
  if (id === ID_ABRIR) {
    todas.label = { signature: "s", value: "Abrir Athena" };
    todas.enabled = { signature: "b", value: true };
    todas.visible = { signature: "b", value: true };
  } else if (id === 2) {
    todas.type = { signature: "s", value: "separator" };
    todas.visible = { signature: "b", value: true };
  } else if (id === ID_SALIR) {
    todas.label = { signature: "s", value: "Salir" };
    todas.enabled = { signature: "b", value: true };
    todas.visible = { signature: "b", value: true };
  }
  if (nombres.length === 0) return todas;
  const filtradas: Record<string, VariantePlana> = {};
  for (const n of nombres) if (todas[n]) filtradas[n] = todas[n];
  return filtradas;
}

/** Layout DBusMenu (puro): [revisión, [id, props, hijos]]. */
export function construirLayout(
  revision: number,
  depth: number,
  propertyNames: string[],
): [number, NodoMenu] {
  const hijos: NodoMenu[] =
    depth === 0
      ? []
      : [ID_ABRIR, 2, ID_SALIR].map((id) => [id, propsDe(id, propertyNames), []]);
  return [revision, [0, {}, hijos]];
}

export async function iniciarTray(opts: { url: string; onQuit: () => void }): Promise<void> {
  if (process.env.ATHENA_TRAY === "0") return;
  if (process.platform !== "linux") return;
  try {
    // dbus-next trae tipos parciales y su API de servicio se usa sin
    // decoradores (configureMembers): el any queda confinado aquí.
    const dbus = (await import("dbus-next")) as any;
    const { Interface } = dbus.interface;
    const Variant = dbus.Variant;
    const bus = dbus.sessionBus();
    // un bus caído jamás tumba el servidor
    bus.on?.("error", () => {});

    const abrir = () => {
      execFile("xdg-open", [opts.url], () => {});
    };
    const ejecutar = (id: number) => {
      const accion = accionMenu(id);
      if (accion === "abrir") abrir();
      else if (accion === "salir") opts.onQuit();
    };
    const aVariantes = (props: Record<string, VariantePlana>) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(props)) out[k] = new Variant(v.signature, v.value);
      return out;
    };
    const revision = 1;

    class Item extends Interface {
      constructor() {
        super("org.freedesktop.StatusNotifierItem");
      }
      get Status() {
        return "Active";
      }
      get Title() {
        return "Athena";
      }
      get Id() {
        return "athena";
      }
      get IconName() {
        return "athena";
      }
      get AttentionIconName() {
        return "athena";
      }
      get Category() {
        return "ApplicationStatus";
      }
      get ItemIsMenu() {
        return true;
      }
      get Menu() {
        return "/StatusNotifierItem/Menu";
      }
      Activate() {
        abrir();
      }
      SecondaryActivate() {
        abrir();
      }
      ContextMenu() {
        // el host muestra el menú DBusMenu él solo (ItemIsMenu)
      }
    }
    Item.configureMembers({
      properties: {
        Status: { signature: "s", access: "read" },
        Title: { signature: "s", access: "read" },
        Id: { signature: "s", access: "read" },
        IconName: { signature: "s", access: "read" },
        AttentionIconName: { signature: "s", access: "read" },
        Category: { signature: "s", access: "read" },
        ItemIsMenu: { signature: "b", access: "read" },
        Menu: { signature: "o", access: "read" },
      },
      methods: {
        Activate: { inSignature: "ii", outSignature: "" },
        SecondaryActivate: { inSignature: "ii", outSignature: "" },
        ContextMenu: { inSignature: "ii", outSignature: "" },
      },
    });

    class Menu extends Interface {
      constructor() {
        super("com.canonica.dbusmenu");
      }
      GetLayout(_id: number, depth: number, propertyNames: string[]) {
        const [rev, raiz] = construirLayout(revision, depth, propertyNames ?? []);
        // cada hijo viaja como Variant('(ia{sv}av)'), no como struct suelto
        const convertir = (nodo: NodoMenu): unknown => [
          nodo[0],
          aVariantes(nodo[1]),
          nodo[2].map((hijo) => new Variant("(ia{sv}av)", convertir(hijo))),
        ];
        return [rev, convertir(raiz)];
      }
      GetGroupProperties(ids: number[], propertyNames: string[]) {
        return ids.map((id) => [id, aVariantes(propsDe(id, propertyNames ?? []))]);
      }
      AboutToShow() {
        return false;
      }
      Event(id: number, eventId: string) {
        if (eventId === "clicked") ejecutar(id);
      }
    }
    Menu.configureMembers({
      methods: {
        GetLayout: { inSignature: "iias", outSignature: "u(ia{sv}av)" },
        GetGroupProperties: { inSignature: "aias", outSignature: "aia{sv}" },
        AboutToShow: { inSignature: "i", outSignature: "b" },
        Event: { inSignature: "isvu", outSignature: "" },
      },
    });

    bus.export("/StatusNotifierItem", new Item());
    bus.export("/StatusNotifierItem/Menu", new Menu());

    // Nombre propio por instancia al estilo KStatusNotifierItem: el watcher
    // de KDE solo lista servicios con nombre; con el único (:1.x) no aparece.
    const nombreItem = `org.kde.StatusNotifierItem-${process.pid}-1`;
    const dueno = await bus.requestName(nombreItem, 4); // 4 = DO_NOT_QUEUE
    if (dueno !== 1) return; // otra instancia ya tiene la bandeja

    // Registro en el watcher que haya: KDE primero (org.kde), luego Ayatana.
    // Ojo al formato: el watcher de KDE quiere solo el nombre del servicio
    // (él añade /StatusNotifierItem); el de Ayatana, nombre + path.
    let registrado = false;
    for (const [nombreWatcher, conPath] of [
      ["org.kde.StatusNotifierWatcher", false],
      ["org.ayatana.StatusNotifierWatcher", true],
    ] as const) {
      try {
        const obj = await bus.getProxyObject(nombreWatcher, "/StatusNotifierWatcher");
        const watcher = obj.getInterface(nombreWatcher);
        await watcher.RegisterStatusNotifierItem(
          conPath ? `${nombreItem}/StatusNotifierItem` : nombreItem,
        );
        registrado = true;
        break;
      } catch {
        /* ese watcher no está; se prueba el siguiente */
      }
    }
    if (registrado) {
      console.log("🧭 Bandeja de sistema activa: icono de Athena junto al reloj");
    }
  } catch {
    /* sin bandeja el servidor sigue igual */
  }
}
