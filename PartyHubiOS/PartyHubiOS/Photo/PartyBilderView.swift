import SwiftUI
import PhotosUI

struct PartyBilderView: View {
    let partyName: String

    @State private var selectedItems: [PhotosPickerItem] = []
    @State private var geladeneBilder: [URL] = []
    @State private var ausgewaehlteBilderZumLoeschen = Set<URL>()
    @State private var istImBearbeitungsModus = false
    @State private var bildZumTeilen: UIImage?
    @State private var zeigeShareSheet = false
    @State private var speicherFehler: String?

    var body: some View {
        VStack(spacing: 0) {

            // MARK: – Foto Grid
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100))], spacing: 8) {
                    ForEach(geladeneBilder, id: \.self) { url in
                        ZStack(alignment: .topTrailing) {
                            if let daten = try? Data(contentsOf: url),
                               let bild = UIImage(data: daten) {
                                Image(uiImage: bild)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 100, height: 100)
                                    .clipped()
                                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                    .opacity(ausgewaehlteBilderZumLoeschen.contains(url) ? 0.5 : 1.0)
                                    .onTapGesture {
                                        if istImBearbeitungsModus {
                                            waehleBildAus(url: url)
                                        }
                                    }
                                    .contextMenu {
                                        Button {
                                            bildZumTeilen = bild
                                            zeigeShareSheet = true
                                        } label: {
                                            Label("Share", systemImage: "square.and.arrow.up")
                                        }
                                    }
                            }

                            if istImBearbeitungsModus {
                                Image(systemName: ausgewaehlteBilderZumLoeschen.contains(url)
                                      ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(Color("primary dark blue"))
                                    .padding(5)
                            }
                        }
                    }
                }
                .padding(16)
            }
            .sheet(isPresented: $zeigeShareSheet) {
                if let image = bildZumTeilen {
                    ShareSheet(image: image)
                }
            }

            // MARK: – Bottom Buttons
            VStack(spacing: 0) {
                Divider()

                if istImBearbeitungsModus && !ausgewaehlteBilderZumLoeschen.isEmpty {
                    Button(action: loescheAusgewaehlteBilder) {
                        Label("\(ausgewaehlteBilderZumLoeschen.count) Photos delete", systemImage: "trash")
                            .frame(maxWidth: .infinity)
                            .frame(height: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.red)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .padding(16)

                } else if !istImBearbeitungsModus {
                    PhotosPicker(selection: $selectedItems, matching: .images) {
                        Label("Photos add", systemImage: "plus")
                            .frame(maxWidth: .infinity)
                            .frame(height: 44)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color("primary dark blue"))
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .padding(16)
                    .onChange(of: selectedItems) { _, auswahl in
                        guard !auswahl.isEmpty else { return }
                        selectedItems = []
                        Task { await speichereBilder(auswahl) }
                    }
                }
            }
            .background(Color(.systemGroupedBackground))
        }
        .navigationTitle(partyName)
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button(istImBearbeitungsModus ? "Finish" : "Edit") {
                    istImBearbeitungsModus.toggle()
                    ausgewaehlteBilderZumLoeschen.removeAll()
                }
            }
        }
        .onAppear { ladeBilderAusOrdner() }
        .alert("Photos not saved", isPresented: .init(
            get: { speicherFehler != nil },
            set: { if !$0 { speicherFehler = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(speicherFehler ?? "")
        }
    }

    func waehleBildAus(url: URL) {
        if ausgewaehlteBilderZumLoeschen.contains(url) {
            ausgewaehlteBilderZumLoeschen.remove(url)
        } else {
            ausgewaehlteBilderZumLoeschen.insert(url)
        }
    }

    func loescheAusgewaehlteBilder() {
        let fm = FileManager.default
        for url in ausgewaehlteBilderZumLoeschen {
            try? fm.removeItem(at: url)
        }
        ausgewaehlteBilderZumLoeschen.removeAll()
        istImBearbeitungsModus = false
        ladeBilderAusOrdner()
    }

    /// Saves every picked photo and reports the ones that could not be read or written.
    @MainActor
    func speichereBilder(_ items: [PhotosPickerItem]) async {
        guard let folder = getPartyFolder() else {
            speicherFehler = "The photo folder for this party could not be created. No photos were saved."
            return
        }
        var fehlgeschlagen = 0
        for item in items {
            do {
                guard let imageData = try await item.loadTransferable(type: Data.self) else {
                    fehlgeschlagen += 1
                    continue
                }
                let fileURL = folder.appendingPathComponent("Bild_\(UUID().uuidString).jpg")
                try imageData.write(to: fileURL, options: .atomic)
            } catch {
                fehlgeschlagen += 1
            }
        }
        ladeBilderAusOrdner()
        if fehlgeschlagen > 0 {
            speicherFehler = "\(fehlgeschlagen) of \(items.count) photos could not be saved. Please pick them again."
        }
    }

    func ladeBilderAusOrdner() {
        guard let pfad = getPartyFolder() else {
            self.geladeneBilder = []
            return
        }
        let dateien = try? FileManager.default.contentsOfDirectory(at: pfad, includingPropertiesForKeys: nil)
        self.geladeneBilder = dateien ?? []
    }

    func getPartyFolder() -> URL? {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let folder = docs.appendingPathComponent(partyName)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            return folder
        } catch {
            return nil
        }
    }
}

struct ShareSheet: UIViewControllerRepresentable {
    let image: UIImage

    func makeUIViewController(context: Context) -> UIActivityViewController {
        let activityItems: [Any] = [image]
        let controller = UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
        return controller
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
