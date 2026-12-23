import SwiftUI

struct ChatView: View {
    @AppStorage("apiBaseURL") private var apiBaseURL = ""
    @State private var apiKey = ""
    @State private var messages: [ChatMessage] = []
    @State private var prompt = ""
    @State private var isSending = false
    @State private var showingSettings = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 12) {
                            if messages.isEmpty {
                                ContentUnavailableView(
                                    "Hola, soy OurStyle",
                                    systemImage: "sparkles",
                                    description: Text("Pregúntame, pide una explicación o empieza a escribir.")
                                )
                                .padding(.top, 48)
                            }
                            ForEach(messages) { message in
                                MessageBubble(message: message)
                                    .id(message.id)
                            }
                            if isSending {
                                ProgressView("OurStyle está pensando…")
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.horizontal)
                            }
                        }
                        .padding(.vertical)
                    }
                    .onChange(of: messages.count) {
                        guard let lastID = messages.last?.id else { return }
                        withAnimation {
                            proxy.scrollTo(lastID, anchor: .bottom)
                        }
                    }
                }

                HStack(alignment: .bottom, spacing: 10) {
                    TextField("Escribe tu mensaje…", text: $prompt, axis: .vertical)
                        .lineLimit(1...5)
                        .textFieldStyle(.roundedBorder)
                        .disabled(isSending)

                    Button(action: sendMessage) {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.system(size: 32))
                    }
                    .disabled(isSending || prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .accessibilityLabel("Enviar mensaje")
                }
                .padding()

                Text("OurStyle · Créditos: @DylanXIT")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(.bottom, 8)
            }
            .navigationTitle("OurStyle")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showingSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                    .accessibilityLabel("Configuración")
                }
            }
            .sheet(isPresented: $showingSettings) {
                SettingsView(apiBaseURL: $apiBaseURL, apiKey: $apiKey)
            }
            .alert("No se pudo completar", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("Aceptar", role: .cancel) { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
            .task {
                do {
                    apiKey = try KeychainStore.loadAPIKey() ?? ""
                } catch {
                    errorMessage = "No se pudo leer la clave guardada."
                }
                if apiBaseURL.isEmpty || apiKey.isEmpty {
                    showingSettings = true
                }
            }
        }
    }

    private func sendMessage() {
        let text = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !isSending else { return }

        prompt = ""
        messages.append(ChatMessage(role: .user, content: text))
        isSending = true
        Task {
            defer { isSending = false }
            do {
                let reply = try await OurStyleClient.send(
                    message: text,
                    history: Array(messages.dropLast()),
                    baseURL: apiBaseURL,
                    apiKey: apiKey
                )
                messages.append(ChatMessage(role: .assistant, content: reply))
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }
}

private struct MessageBubble: View {
    let message: ChatMessage

    var body: some View {
        HStack {
            if message.role == .user {
                Spacer(minLength: 48)
            }
            Text(message.content)
                .padding(12)
                .background(
                    message.role == .user
                        ? Color.accentColor.opacity(0.16)
                        : Color.secondary.opacity(0.12),
                    in: RoundedRectangle(cornerRadius: 16)
                )
            if message.role == .assistant {
                Spacer(minLength: 48)
            }
        }
        .padding(.horizontal)
        .frame(maxWidth: .infinity)
    }
}

private struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Binding var apiBaseURL: String
    @Binding var apiKey: String
    @State private var saveError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Conexión") {
                    TextField("URL base de la API", text: $apiBaseURL)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                        .autocorrectionDisabled()
                    SecureField("Clave de API", text: $apiKey)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
                Section {
                    Text("Usa HTTPS fuera de pruebas locales. La clave se guarda en el llavero del dispositivo.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Configuración")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") { save() }
                }
            }
            .alert("No se pudo guardar", isPresented: Binding(
                get: { saveError != nil },
                set: { if !$0 { saveError = nil } }
            )) {
                Button("Aceptar", role: .cancel) { saveError = nil }
            } message: {
                Text(saveError ?? "")
            }
        }
    }

    private func save() {
        do {
            try KeychainStore.saveAPIKey(apiKey.trimmingCharacters(in: .whitespacesAndNewlines))
            dismiss()
        } catch {
            saveError = "No se pudo guardar la clave en el llavero."
        }
    }
}
