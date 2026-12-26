import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

type User = ReturnType<typeof userEvent.setup>;

export interface Garment {
  size?: string;
  fit?: string;
  sleeve?: string;
  occasion?: string;
  color?: string;
  colorFamily?: string;
  material?: string;
}

/** Walks "Vender" question by question. Stops before the last button unless `publish` is set. */
export async function answer(
  user: User,
  opts: { category: string; photo?: File; garment?: Garment | false; publish?: boolean; originalPrice?: string; title?: string },
) {
  await screen.findByRole("heading", { level: 1, name: "Empieza con una foto" });
  if (opts.photo) {
    await user.upload(screen.getByLabelText("Elegir foto"), opts.photo);
    await user.click(screen.getByRole("button", { name: "Seguir" }));
  } else {
    await user.click(screen.getByRole("button", { name: "Ahora no, seguir sin foto" }));
  }

  await screen.findByRole("heading", { level: 1, name: "¿Qué es?" });
  await user.type(screen.getByLabelText(/^Nombre/), opts.title ?? "Camisa de lino azul");
  await user.selectOptions(screen.getByLabelText(/^Categoría/), opts.category);
  await user.type(screen.getByLabelText(/^Marca/), "Columbia");
  await user.click(screen.getByRole("button", { name: "Seguir" }));

  await screen.findByRole("heading", { level: 1, name: "¿Cómo está?" });
  await user.click(screen.getByRole("radio", { name: /Muy bueno/ }));
  await user.click(screen.getByRole("button", { name: "Seguir" }));

  await screen.findByRole("heading", { level: 1, name: "¿Cuánto pides?" });
  await user.type(screen.getByLabelText(/^Precio en pesos/), "1499.90");
  if (opts.originalPrice) await user.type(screen.getByLabelText(/^Cuánto costaba nuevo/), opts.originalPrice);
  await user.type(screen.getByLabelText(/^Ciudad/), "Culiacán");

  if (opts.category === "clothing") {
    await user.click(screen.getByRole("button", { name: "Seguir" }));
    await screen.findByRole("heading", { level: 1, name: "Los datos de la prenda" });
    const g = opts.garment;
    if (g) {
      await user.selectOptions(screen.getByLabelText(/^Talla/), g.size ?? "M");
      await user.selectOptions(screen.getByLabelText(/^Corte/), g.fit ?? "men");
      await user.selectOptions(screen.getByLabelText(/^Manga/), g.sleeve ?? "long");
      await user.selectOptions(screen.getByLabelText(/^Ocasión/), g.occasion ?? "sea");
      await user.type(screen.getByLabelText(/^Color \*/), g.color ?? "Azul marino");
      await user.selectOptions(screen.getByLabelText(/^Familia de color/), g.colorFamily ?? "sea");
      await user.type(screen.getByLabelText(/^Material/), g.material ?? "Lino");
    }
  }
  if (opts.publish) await user.click(screen.getByRole("button", { name: "Publicar" }));
}
