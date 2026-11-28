// Controle de volume por aplicativo no Windows (o mesmo do "Mixer de volume").
// Usado pelo ajudante do Maestro para fazer o fade do Spotify sem mexer no volume geral.
//
// Fala direto com a Core Audio API (IAudioSessionManager2 / ISimpleAudioVolume) via COM.
// É compilado uma única vez pelo PowerShell (Add-Type) e guardado em cache.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace Maestro
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int Item(int index, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IntPtr properties);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionManager2
    {
        [PreserveSig] int GetAudioSessionControl(IntPtr sessionGuid, int streamFlags, out IntPtr sessionControl);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr sessionGuid, int streamFlags, out IntPtr audioVolume);
        [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnum);
        [PreserveSig] int RegisterSessionNotification(IntPtr notification);
        [PreserveSig] int UnregisterSessionNotification(IntPtr notification);
        [PreserveSig] int RegisterDuckNotification([MarshalAs(UnmanagedType.LPWStr)] string sessionId, IntPtr notification);
        [PreserveSig] int UnregisterDuckNotification(IntPtr notification);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionEnumerator
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
    }

    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioSessionControl2
    {
        // IAudioSessionControl
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string value, ref Guid eventContext);
        [PreserveSig] int GetGroupingParam(out Guid groupingId);
        [PreserveSig] int SetGroupingParam(ref Guid groupingId, ref Guid eventContext);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr client);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr client);
        // IAudioSessionControl2
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetProcessId(out uint processId);
        [PreserveSig] int IsSystemSoundsSession();
        [PreserveSig] int SetDuckingPreference(bool optOut);
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ISimpleAudioVolume
    {
        [PreserveSig] int SetMasterVolume(float level, ref Guid eventContext);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute(bool mute, ref Guid eventContext);
        [PreserveSig] int GetMute(out bool mute);
    }

    /// <summary>Uma sessão de áudio de um app (o que aparece no Mixer de volume).</summary>
    public class SessaoDeAudio
    {
        public uint Pid;
        public string Processo;
        public string Identificador;
        public int Estado; // 0 inativa, 1 ativa, 2 expirada
        internal ISimpleAudioVolume Volume;

        public float Ler()
        {
            float v;
            return Volume.GetMasterVolume(out v) == 0 ? v : -1f;
        }

        public void Definir(float v)
        {
            Guid contexto = AudioPorApp.Contexto;
            Volume.SetMasterVolume(Math.Max(0f, Math.Min(1f, v)), ref contexto);
        }
    }

    /// <summary>Conjunto de sessões de um mesmo app (ex.: o Spotify pode ter mais de uma).</summary>
    public class AlvoDeAudio : IDisposable
    {
        public readonly List<SessaoDeAudio> Sessoes = new List<SessaoDeAudio>();
        public int Quantidade { get { return Sessoes.Count; } }

        public float[] Ler()
        {
            var r = new float[Sessoes.Count];
            for (int i = 0; i < r.Length; i++) r[i] = Sessoes[i].Ler();
            return r;
        }

        public void Definir(float[] valores)
        {
            for (int i = 0; i < Sessoes.Count && i < valores.Length; i++)
                if (valores[i] >= 0) Sessoes[i].Definir(valores[i]);
        }

        public void DefinirTodos(float valor)
        {
            foreach (var s in Sessoes) s.Definir(valor);
        }

        /// <summary>
        /// Rampa de volume suave: interpola em decibéis (o ouvido percebe como uniforme)
        /// com suavização nas pontas. Mesma curva usada nas abas do navegador.
        /// </summary>
        public void Rampa(float[] de, float[] para, int ms)
        {
            if (ms <= 0 || Sessoes.Count == 0)
            {
                Definir(para);
                return;
            }
            var relogio = Stopwatch.StartNew();
            while (true)
            {
                double t = Math.Min(1.0, relogio.Elapsed.TotalMilliseconds / ms);
                var atual = new float[Sessoes.Count];
                for (int i = 0; i < atual.Length; i++) atual[i] = (float)AudioPorApp.Curva(de[i], para[i], t);
                Definir(atual);
                if (t >= 1.0) break;
                Thread.Sleep(10);
            }
            Definir(para);
        }

        public void Dispose()
        {
            foreach (var s in Sessoes)
            {
                try { Marshal.ReleaseComObject(s.Volume); } catch { }
            }
            Sessoes.Clear();
        }
    }

    public static class AudioPorApp
    {
        internal static Guid Contexto = new Guid("6D61657374726F2D6175646900000001");
        const double Piso = 0.005;

        public static double Curva(double de, double para, double t)
        {
            if (t >= 1.0) return para;
            double e = t * t * (3 - 2 * t);
            double a = Math.Max(de, Piso), b = Math.Max(para, Piso);
            return a * Math.Pow(b / a, e);
        }

        static string NomeDoProcesso(uint pid)
        {
            try { return Process.GetProcessById((int)pid).ProcessName; }
            catch { return ""; }
        }

        /// <summary>Lista todas as sessões de áudio de todos os dispositivos de saída ativos.</summary>
        public static List<SessaoDeAudio> Listar()
        {
            var resultado = new List<SessaoDeAudio>();
            var enumerador = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            IMMDeviceCollection dispositivos;
            if (enumerador.EnumAudioEndpoints(0 /* eRender */, 1 /* ATIVO */, out dispositivos) != 0) return resultado;
            int nDisp;
            dispositivos.GetCount(out nDisp);
            Guid iidGerente = typeof(IAudioSessionManager2).GUID;
            for (int d = 0; d < nDisp; d++)
            {
                IMMDevice disp;
                if (dispositivos.Item(d, out disp) != 0) continue;
                object o;
                if (disp.Activate(ref iidGerente, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o) != 0) continue;
                var gerente = (IAudioSessionManager2)o;
                IAudioSessionEnumerator sessoes;
                if (gerente.GetSessionEnumerator(out sessoes) != 0) continue;
                int n;
                sessoes.GetCount(out n);
                for (int i = 0; i < n; i++)
                {
                    IAudioSessionControl2 ctl;
                    if (sessoes.GetSession(i, out ctl) != 0) continue;
                    if (ctl.IsSystemSoundsSession() == 0) { continue; } // S_OK = é a sessão de sons do sistema
                    uint pid;
                    ctl.GetProcessId(out pid);
                    string ident;
                    ctl.GetSessionInstanceIdentifier(out ident);
                    int estado;
                    ctl.GetState(out estado);
                    var volume = ctl as ISimpleAudioVolume;
                    if (volume == null) continue;
                    resultado.Add(new SessaoDeAudio
                    {
                        Pid = pid,
                        Processo = NomeDoProcesso(pid),
                        Identificador = ident ?? "",
                        Estado = estado,
                        Volume = volume,
                    });
                }
            }
            return resultado;
        }

        /// <summary>
        /// Abre as sessões de um app. Uma sessão entra se o nome do processo for igual a
        /// algum dos nomes, ou se o identificador (que traz o caminho do .exe e o pacote)
        /// contiver algum dos trechos.
        /// </summary>
        public static AlvoDeAudio Abrir(string[] nomesDeProcesso, string[] trechosDoIdentificador)
        {
            var alvo = new AlvoDeAudio();
            foreach (var s in Listar())
            {
                bool entra = false;
                foreach (var nome in nomesDeProcesso ?? new string[0])
                    if (!string.IsNullOrEmpty(nome) && string.Equals(s.Processo, nome, StringComparison.OrdinalIgnoreCase)) entra = true;
                foreach (var trecho in trechosDoIdentificador ?? new string[0])
                    if (!string.IsNullOrEmpty(trecho) && s.Identificador.IndexOf(trecho, StringComparison.OrdinalIgnoreCase) >= 0) entra = true;
                if (entra) alvo.Sessoes.Add(s);
                else { try { Marshal.ReleaseComObject(s.Volume); } catch { } }
            }
            return alvo;
        }
    }
}
