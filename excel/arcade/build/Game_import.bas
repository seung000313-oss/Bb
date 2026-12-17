Attribute VB_Name = "Game"
' Signature Nine - Excel one-game arcade (no save, separate from the web game).
' The sheet looks like a sales report. Baseball terms are hidden behind business words:
'   pitch      = click a cell of the 5x5 matrix (inner 3x3 = strike zone), pitch type = "scenario" button
'   swing      = press the space bar when the ball reaches the plate ("apply rate" 100%)
'   field view = the scatter chart; pitch and batted ball are drawn as chart series
' Korean string literals are turned into U("hex") calls by tools/build_excel_arcade.py,
' so the stored VBA project stays plain ASCII on any system code page.
Option Explicit

#If Mac Then
#ElseIf VBA7 Then
Private Declare PtrSafe Function GetAsyncKeyState Lib "user32" (ByVal vKey As Long) As Integer
#Else
Private Declare Function GetAsyncKeyState Lib "user32" (ByVal vKey As Long) As Integer
#End If

Private Const PI As Double = 3.14159265358979
' matrix (main sheet): S11:W15
Private Const MAT_ROW As Long = 11
Private Const MAT_COL As Long = 19
' timing (seconds)
Private Const LEAD As Double = 0.07
Private Const SWING_T As Double = 0.16
Private Const FRAME As Double = 0.025
' chart data ranges (data sheet)
Private Const R_PITCH As String = "N3:O22"
Private Const R_HIT As String = "Q3:R26"
Private Const R_BAT As String = "T3:U4"
Private Const N_PITCH As Long = 20
Private Const N_HIT As Long = 24
Private Const R_PARM As String = "W21:X21"     ' pitcher arm (hand point) in the figure series
Private Const R_STANDS As String = "AC3:AD29"  ' 9 stand bars x (base, top, gap)
Private Const R_LOG As String = "Y10:AD29"     ' at-bat log on the main sheet, newest on top
Private Const XK As Double = 1.85             ' x units per y unit on screen (side view)

Private gMode As Integer          ' 1 = vs CPU (I am home), 2 = two players
Private gInnings As Integer
Private gInning As Integer
Private gHalf As Integer          ' 0 = top (away bats), 1 = bottom (home bats)
Private gOuts As Integer
Private gBalls As Integer
Private gStrikes As Integer
Private gScore(0 To 1) As Integer
Private gHits(0 To 1) As Integer
Private gLine(0 To 1, 1 To 12) As Integer
Private gBase(1 To 3) As Boolean
Private gPitch As Integer         ' 1 fastball, 2 curve, 3 changeup
Private gBusy As Boolean
Private gOver As Boolean
Private gStarted As Boolean
Private gNextCpu As Date
Private gCpuPending As Boolean
Private gLastR As Integer
Private gLastC As Integer
Private gPT() As Variant
Private gPN As Long
Private gHT() As Variant
Private gHN As Long
Private gLastPT As Integer
Private gLastDist As Long
Private gPAEnd As Boolean
Private gEscAt As Double
Private gEscWas As Boolean
Private gEscHit As Boolean
Private gPA(0 To 1) As Integer
Private gHR(0 To 1) As Integer
Private gK(0 To 1) As Integer

' ---------------------------------------------------------------- helpers

Private Function U(ByVal h As String) As String
    Dim i As Long, s As String
    For i = 1 To Len(h) Step 4
        s = s & ChrW(Val("&H" & Mid$(h, i, 4) & "&"))
    Next i
    U = s
End Function

Private Function Main() As Worksheet
    Set Main = ThisWorkbook.Worksheets(1)
End Function

Private Function Dat() As Worksheet
    Set Dat = ThisWorkbook.Worksheets(3)
End Function

Private Function Summ() As Worksheet
    Set Summ = ThisWorkbook.Worksheets(4)
End Function

Private Function OnMain() As Boolean
    On Error Resume Next
    OnMain = (ActiveWorkbook Is ThisWorkbook)
    If OnMain Then OnMain = (ThisWorkbook.ActiveSheet.Index = 1)
End Function

Private Function EscDown() As Boolean
#If Mac Then
    EscDown = False
#Else
    EscDown = (GetAsyncKeyState(&H1B) And &H8000) <> 0
#End If
End Function

' Esc pressed while a macro loop is running (OnKey cannot fire then)
Private Sub EscCheck()
    Dim k As Boolean
    k = EscDown()
    If k And Not gEscWas Then
        If ActiveWorkbook Is ThisWorkbook Then
            gEscHit = True
            BossKey
        End If
    End If
    gEscWas = k
End Sub

Private Function KeyDown() As Boolean
#If Mac Then
    KeyDown = False
#Else
    KeyDown = (GetAsyncKeyState(&H20) And &H8000) <> 0
#End If
End Function

Private Function Since(ByVal t0 As Double) As Double
    Dim d As Double
    d = Timer - t0
    If d < 0 Then d = d + 86400#
    Since = d
End Function

Private Sub Pause(ByVal sec As Double)
    Dim t0 As Double
    t0 = Timer
    Do While Since(t0) < sec
        EscCheck
        DoEvents
    Loop
End Sub

Private Sub Comment(ByVal txt As String)
    Main.Range("R24").Value = txt
End Sub

Private Sub Hint(ByVal txt As String)
    Main.Range("R29").Value = txt
End Sub

Private Sub Park()
    ' move the selection off the matrix so the same cell can be clicked again
    Application.EnableEvents = False
    On Error Resume Next
    Main.Range("R24").Select
    On Error GoTo 0
    Application.EnableEvents = True
End Sub

Private Sub TrailAdd(ByRef tr() As Variant, ByRef n As Long, ByVal maxN As Long, ByVal x As Double, ByVal y As Double)
    Dim i As Long
    If n >= maxN Then
        For i = 1 To maxN - 1
            tr(i, 1) = tr(i + 1, 1)
            tr(i, 2) = tr(i + 1, 2)
        Next i
        n = maxN - 1
    End If
    n = n + 1
    tr(n, 1) = Round(x, 2)
    tr(n, 2) = Round(y, 2)
End Sub

' ---------------------------------------------------------------- entry points

Public Sub Boot()
    Randomize
    KeysOn
    On Error Resume Next
    Main.Activate
    On Error GoTo 0
    StartNew 1
    Park
End Sub

Public Sub KeysOn()
    Application.OnKey " ", "SpaceKey"
    Application.OnKey "{ESC}", "BossKey"
End Sub

Public Sub KeysOff()
    Application.OnKey " "
    Application.OnKey "{ESC}"
End Sub

' Esc: main sheet -> plain summary sheet, anywhere else -> back to the main sheet
Public Sub BossKey()
    If gEscAt > 0 And Since(gEscAt) < 0.4 Then Exit Sub
    gEscAt = Timer
    On Error Resume Next
    If OnMain() Then
        Summ.Activate
        Summ.Range("B4").Select
    Else
        ThisWorkbook.Activate
        Main.Activate
        Park
    End If
End Sub

Public Sub Shutdown()
    CancelCpu
    KeysOff
End Sub

Public Sub SpaceKey()
    ' space bar while no ball is in the air: do nothing (keeps cells from being edited)
End Sub

Public Sub NewGame1()
    KeysOn
    StartNew 1
    Park
End Sub

Public Sub NewGame2()
    KeysOn
    StartNew 2
    Park
End Sub

Public Sub PickPitch1()
    SetPitch 1
End Sub

Public Sub PickPitch2()
    SetPitch 2
End Sub

Public Sub PickPitch3()
    SetPitch 3
End Sub

Private Sub SetPitch(ByVal pt As Integer)
    If gBusy Then Exit Sub
    gPitch = pt
    Main.Range("V5").Value = PitchName(gPitch)
End Sub

' called from the main sheet's Worksheet_SelectionChange
Public Sub CellPick(ByVal Target As Range)
    Dim r As Long, c As Long
    If Target Is Nothing Then Exit Sub
    If Target.Cells.Count <> 1 Then Exit Sub
    If Target.Worksheet.Index <> 1 Then Exit Sub
    r = Target.Row - MAT_ROW + 1
    c = Target.Column - MAT_COL + 1
    If r < 1 Or r > 5 Or c < 1 Or c > 5 Then Exit Sub
    If gBusy Then Exit Sub
    If Not gStarted Then
        KeysOn
        StartNew 1
    End If
    If gOver Then
        Comment U("BD84C11DC7740020B05DB0ACC5B4C694002E00200027C0C80020BD84C11D00270020B2E8CD94B97C0020B204B974C138C694002E")
    ElseIf CpuPitches() Then
        Comment U("C9C0AE08C7400020AC70B798CC980020C790B8CC0020C218C2E00020CC28B840C608C694002E0020BC18C601B960002000310030003000250020C21CAC04C5D0002000530070006100630065002E")
    Else
        DoPitch CInt(r), CInt(c), gPitch
    End If
    Park
End Sub

Public Sub CpuPitch()
    Dim r As Integer, c As Integer, pt As Integer, x As Double
    gCpuPending = False
    If gBusy Or gOver Then Exit Sub
    If Not CpuPitches() Then Exit Sub
    If Not OnMain() Then
        ScheduleCpu 2
        Exit Sub
    End If
    x = Rnd
    If x < 0.5 Then
        pt = 1
    ElseIf x < 0.75 Then
        pt = 2
    Else
        pt = 3
    End If
    If Rnd < 0.62 Then
        r = 2 + Int(Rnd * 3)
        c = 2 + Int(Rnd * 3)
    Else
        Do
            r = 1 + Int(Rnd * 5)
            c = 1 + Int(Rnd * 5)
        Loop Until r = 1 Or r = 5 Or c = 1 Or c = 5
    End If
    DoPitch r, c, pt
End Sub

' ---------------------------------------------------------------- game flow

Private Function CpuBats() As Boolean
    CpuBats = (gMode = 1 And gHalf = 0)
End Function

Private Function CpuPitches() As Boolean
    CpuPitches = (gMode = 1 And gHalf = 1)
End Function

Private Function TeamName(ByVal t As Integer) As String
    If t = 0 Then TeamName = U("AC70B798CC9800200041") Else TeamName = U("B2F9C0AC")
End Function

Private Function PitchName(ByVal pt As Integer) As String
    Select Case pt
        Case 1: PitchName = U("AE30BCF8C548")
        Case 2: PitchName = U("BCC0B3D9C548")
        Case Else: PitchName = U("BCF4C218C548")
    End Select
End Function

Private Sub StartNew(ByVal mode As Integer)
    Dim i As Integer, j As Integer, v As Variant
    If gBusy Then Exit Sub
    CancelCpu
    Randomize
    gMode = mode
    v = Main.Range("S2").Value
    If IsNumeric(v) And Not IsEmpty(v) Then gInnings = CInt(v) Else gInnings = 3
    If gInnings < 1 Then gInnings = 1
    If gInnings > 9 Then gInnings = 9
    gInning = 1: gHalf = 0
    gOuts = 0: gBalls = 0: gStrikes = 0
    For i = 0 To 1
        gScore(i) = 0: gHits(i) = 0
        gPA(i) = 0: gHR(i) = 0: gK(i) = 0
        For j = 1 To 12
            gLine(i, j) = 0
        Next j
    Next i
    For i = 1 To 3
        gBase(i) = False
    Next i
    If gPitch < 1 Or gPitch > 3 Then gPitch = 1
    gOver = False
    gBusy = False
    gStarted = True
    Dat.Range(R_PITCH).ClearContents
    Dat.Range(R_HIT).ClearContents
    DrawBat 0
    PitcherPose 0
    Stands 1
    MarkCell 0, 0
    Main.Range(R_LOG).ClearContents
    Main.Range("V4").Value = 0
    Main.Range("V5").Value = PitchName(gPitch)
    If gMode = 1 Then
        Main.Range("V6").Value = U("B2E8B3C500200028B2F9C0AC0020003D0020B0980029")
    Else
        Main.Range("V6").Value = U("0032C7780020AC80D1A0")
    End If
    BeginHalf
End Sub

Private Sub BeginHalf()
    DrawAll
    Comment HalfName() & U("0020C2DCC791002000B70020") & TeamName(gHalf) & U("0020AC80D1A0")
    If CpuPitches() Then ScheduleCpu 2
End Sub

Private Function HalfName() As String
    If gHalf = 0 Then
        HalfName = gInning & U("CC280020C0C1BC18AE30")
    Else
        HalfName = gInning & U("CC280020D558BC18AE30")
    End If
End Function

Private Sub ScheduleCpu(ByVal secs As Long)
    CancelCpu
    gNextCpu = Now + TimeSerial(0, 0, secs)
    gCpuPending = True
    Application.OnTime gNextCpu, "CpuPitch"
End Sub

Private Sub CancelCpu()
    If gCpuPending Then
        On Error Resume Next
        Application.OnTime gNextCpu, "CpuPitch", , False
        On Error GoTo 0
        gCpuPending = False
    End If
End Sub

' ---------------------------------------------------------------- one pitch

Private Sub DrawBat(ByVal p As Double)
    Dim a As Double, v(1 To 2, 1 To 2) As Variant
    If p < 0 Then p = 0
    If p > 1 Then p = 1
    a = (140 - 300 * p) * PI / 180#
    v(1, 1) = -1: v(1, 2) = 11
    v(2, 1) = Round(-1 + Cos(a) * 7 * XK, 2)
    v(2, 2) = Round(11 + Sin(a) * 7, 2)
    Dat.Range(R_BAT).Value = v
End Sub

' 0 set, 1 wind-up, 2 release
Private Sub PitcherPose(ByVal k As Integer)
    Dim v(1 To 1, 1 To 2) As Variant
    Select Case k
        Case 1: v(1, 1) = 31: v(1, 2) = 19.5
        Case 2: v(1, 1) = 22.5: v(1, 2) = 13.5
        Case Else: v(1, 1) = 29: v(1, 2) = 11
    End Select
    Dat.Range(R_PARM).Value = v
End Sub

' stands as short thick radial segments beyond the fence (same formula as the builder)
Private Sub Stands(ByVal boost As Double)
    Dim v(1 To 27, 1 To 2) As Variant, i As Integer, h As Double
    For i = 0 To 8
        h = (8 + i * 2.6 + (i Mod 3)) * boost
        v(i * 3 + 1, 1) = 105 + i * 4
        v(i * 3 + 1, 2) = 0
        v(i * 3 + 2, 1) = 105 + i * 4
        v(i * 3 + 2, 2) = Round(h, 2)
    Next i
    Dat.Range(R_STANDS).Value = v
End Sub

Private Sub Cheer()
    Dim k As Integer
    For k = 1 To 6
        If k Mod 2 = 1 Then Stands 1.55 + Rnd * 0.2 Else Stands 1.15
        Pause 0.13
    Next k
    Stands 1
End Sub

' matchup table: each team's line in this game, and who is entering (pitching) / confirming (batting) now
Private Sub DrawMatchup()
    Dim t As Integer, r As Long, avg As String
    For t = 0 To 1
        r = 5 + t
        With Main
            .Cells(r, 26).Value = gPA(t)
            .Cells(r, 27).Value = gHits(t)
            .Cells(r, 28).Value = gHR(t)
            If gPA(t) > 0 Then avg = Format(gHits(t) / gPA(t), "0.000") Else avg = "-"
            .Cells(r, 29).Value = U("ACBDACE00020B9C8AC100020") & gK(t) & U("002000B70020C2B9C778B9600020") & avg
            If gOver Then
                .Cells(r, 30).Value = "-"
            ElseIf t = gHalf Then
                .Cells(r, 30).Value = U("D655C815")
            Else
                .Cells(r, 30).Value = U("C785B825")
            End If
        End With
    Next t
End Sub

Private Sub LogAdd(ByVal txt As String)
    Dim v As Variant, p As Long, code As String, body As String
    p = InStr(txt, U("002000B70020"))
    If p > 0 Then
        code = Left$(txt, p - 1)
        body = Mid$(txt, p + 3)
    Else
        code = "-"
        body = txt
    End If
    With Main
        v = .Range("Y10:AD28").Value
        .Range("Y11:AD29").Value = v
        If gHalf = 0 Then .Range("Y10").Value = gInning & U("CC280020C0C1") Else .Range("Y10").Value = gInning & U("CC280020D558")
        .Range("Z10").Value = TeamName(gHalf)
        .Range("AA10").Value = PitchName(gLastPT)
        .Range("AB10").Value = code
        .Range("AC10").Value = body
        If gLastDist > 0 Then .Range("AD10").Value = gLastDist Else .Range("AD10").Value = "-"
    End With
End Sub

Private Sub MarkCell(ByVal r As Integer, ByVal c As Integer)
    Dim cell As Range
    If gLastR >= 1 And gLastC >= 1 Then
        Set cell = Main.Cells(MAT_ROW + gLastR - 1, MAT_COL + gLastC - 1)
        If gLastR >= 2 And gLastR <= 4 And gLastC >= 2 And gLastC <= 4 Then
            cell.Interior.Color = RGB(221, 235, 247)
        Else
            cell.Interior.Color = RGB(242, 242, 242)
        End If
    End If
    gLastR = r: gLastC = c
    If r >= 1 And c >= 1 Then
        Main.Cells(MAT_ROW + r - 1, MAT_COL + c - 1).Interior.Color = RGB(255, 192, 0)
    End If
End Sub

Private Sub DoPitch(ByVal r As Integer, ByVal c As Integer, ByVal pt As Integer)
    Dim inZone As Boolean, dur As Double, t0 As Double, el As Double, f As Double
    Dim x As Double, y As Double, yEnd As Double, arc As Double, p As Double
    Dim swingT As Double, cpuSwing As Double, wasDown As Boolean, kd As Boolean
    Dim lastDraw As Double, d As Double, res As Integer

    gBusy = True
    CancelCpu
    Application.EnableCancelKey = 0   ' Esc must not break into the code; EscCheck handles it
    gEscWas = EscDown()
    gEscHit = False
    gLastPT = pt
    On Error GoTo Fail
    inZone = (r >= 2 And r <= 4 And c >= 2 And c <= 4)
    Select Case pt
        Case 1: dur = 0.5 + Rnd * 0.06: arc = 1.5
        Case 2: dur = 0.76 + Rnd * 0.08: arc = 9
        Case Else: dur = 0.68 + Rnd * 0.06: arc = 5
    End Select
    yEnd = 15 - 2.5 * r      ' row 1 (high) .. row 5 (low) at the batter
    Comment PitchName(pt) & U("0020BC18C6010020C911") & ChrW(&H2026)
    Main.Range("V4").Value = 0
    ReDim gPT(1 To N_PITCH, 1 To 2)
    gPN = 0
    ReDim gHT(1 To N_HIT, 1 To 2)
    gHN = 0
    Dat.Range(R_PITCH).ClearContents
    Dat.Range(R_HIT).ClearContents
    DrawBat 0
    PitcherPose 0
    Pause 0.35
    PitcherPose 1
    Pause 0.15
    PitcherPose 2

    cpuSwing = -1
    If CpuBats() Then
        If inZone Then p = 0.78 Else p = 0.3
        If Rnd < p Then cpuSwing = dur - LEAD + (Rnd + Rnd + Rnd - 1.5) * 0.11
    End If

    swingT = -1
    wasDown = KeyDown()
    lastDraw = -1
    t0 = Timer
    Do
        el = Since(t0)
        f = el / dur

        ' input (polled every loop, drawn every FRAME)
        If swingT < 0 Then
            If CpuBats() Then
                If cpuSwing >= 0 And el >= cpuSwing Then swingT = el
            Else
                kd = KeyDown()
                If wasDown Then
                    If Not kd Then wasDown = False
                ElseIf kd Then
                    swingT = el
                End If
            End If
        End If

        If el - lastDraw >= FRAME Or lastDraw < 0 Then
            lastDraw = el
            If f <= 1 Then
                x = 22.5 * (1 - f)
                y = 13.5 + (yEnd - 13.5) * f + arc * f * (1 - f)
            Else
                p = (el - dur) / 0.2
                If p > 1 Then p = 1
                x = -10 * p
                y = yEnd + (2 - yEnd) * p
            End If
            TrailAdd gPT, gPN, N_PITCH, x, y
            Dat.Range(R_PITCH).Value = gPT
            If f > 1 Then Main.Range("V4").Value = 1 Else Main.Range("V4").Value = Round(f, 2)
            If swingT >= 0 Then DrawBat (el - swingT) / SWING_T
            EscCheck
            DoEvents
        End If

        If swingT >= 0 Then
            If el >= dur - LEAD + 0.02 And Abs((swingT + LEAD) - dur) <= 0.13 Then Exit Do
        End If
    Loop Until el > dur + 0.25

    ' finish the swing
    If swingT >= 0 Then
        Do
            p = (Since(t0) - swingT) / SWING_T
            DrawBat p
            EscCheck
            DoEvents
        Loop Until p >= 1
    End If

    MarkCell r, c
    d = 0
    If swingT >= 0 Then d = (swingT + LEAD) - dur
    res = Judge(swingT >= 0, d, r, c, pt)
    ApplyResult res, d
    Pause 0.6
    DrawBat 0
    PitcherPose 0
    gBusy = False
    If gOver Then
        ShowGameOver
    ElseIf CpuPitches() Then
        ScheduleCpu 2
    End If
    ' the same Esc press may still reach OnKey once the macro ends: swallow it
    If gEscHit Then gEscAt = Timer
    Exit Sub
Fail:
    gBusy = False
    Comment U("C624B958003A0020") & Err.Description
End Sub

' result codes
' 0 ball, 1 called strike, 2 swinging strike, 3 foul, 4 ground out, 5 fly out, 6 line/pop out
' 7 single, 8 double, 9 triple, 10 home run
Private Function Judge(ByVal swung As Boolean, ByVal d As Double, ByVal r As Integer, _
                       ByVal c As Integer, ByVal pt As Integer) As Integer
    Dim inZone As Boolean, corner As Boolean, ad As Double, x As Double
    Dim w1 As Double, w2 As Double, w3 As Double
    inZone = (r >= 2 And r <= 4 And c >= 2 And c <= 4)
    If Not swung Then
        If inZone Then Judge = 1 Else Judge = 0
        Exit Function
    End If
    corner = inZone And r <> 3 And c <> 3
    w1 = 0.035: w2 = 0.075: w3 = 0.12
    If Not inZone Then
        w1 = 0.02: w2 = 0.05: w3 = 0.085
    End If
    If pt = 2 Then
        w1 = w1 * 0.9: w2 = w2 * 0.9: w3 = w3 * 0.9
    End If
    ad = Abs(d)
    x = Rnd
    If ad <= w1 Then
        If Not inZone Then
            If x < 0.35 Then
                Judge = 7
            ElseIf x < 0.45 Then
                Judge = 8
            ElseIf x < 0.75 Then
                Judge = 3
            Else
                Judge = 5
            End If
        ElseIf corner Then
            If x < 0.14 Then
                Judge = 10
            ElseIf x < 0.32 Then
                Judge = 8
            ElseIf x < 0.35 Then
                Judge = 9
            ElseIf x < 0.7 Then
                Judge = 7
            Else
                Judge = 6
            End If
        Else
            If x < 0.3 Then
                Judge = 10
            ElseIf x < 0.52 Then
                Judge = 8
            ElseIf x < 0.56 Then
                Judge = 9
            ElseIf x < 0.86 Then
                Judge = 7
            Else
                Judge = 6
            End If
        End If
    ElseIf ad <= w2 Then
        If x < 0.28 Then
            Judge = 7
        ElseIf x < 0.36 Then
            Judge = 8
        ElseIf x < 0.62 Then
            Judge = 3
        ElseIf x < 0.84 Then
            Judge = 4
        Else
            Judge = 5
        End If
    ElseIf ad <= w3 Then
        If x < 0.1 Then
            Judge = 7
        ElseIf x < 0.6 Then
            Judge = 3
        ElseIf x < 0.8 Then
            Judge = 4
        Else
            Judge = 6
        End If
    Else
        Judge = 2
    End If
End Function

Private Function Side(ByVal d As Double) As String
    If d < -0.03 Then
        Side = U("00200028C88CCE210029")
    ElseIf d > 0.03 Then
        Side = U("00200028C6B0CE210029")
    Else
        Side = U("00200028C911C5590029")
    End If
End Function

Private Sub ApplyResult(ByVal res As Integer, ByVal d As Double)
    Dim bat As Integer, txt As String
    bat = gHalf
    gLastDist = 0
    gPAEnd = False
    Select Case res
        Case 0
            gBalls = gBalls + 1
            If gBalls >= 4 Then
                Walk
                txt = U("00460031002000B70020BCF4B95800200034D68C002C00200031B2E8ACC4B85C0020C774AD00")
                NextBatter
            Else
                txt = U("0048002000B70020BCF4B958")
            End If
        Case 1, 2
            gStrikes = gStrikes + 1
            If gStrikes >= 3 Then
                If res = 1 Then txt = U("00520030002000B70020ACBDACE000200033D68C002C0020B9C8AC1000200028BBF8AC80D1A00029") Else txt = U("00520030002000B70020ACBDACE000200033D68C002C0020B9C8AC10")
                AddOut 1
                NextBatter
            Else
                If res = 1 Then txt = U("0057002000B70020ACBDACE000200028BBF8AC80D1A00029") Else txt = U("0057002000B70020ACBDACE0")
            End If
        Case 3
            FlyBall d, 3
            If gStrikes < 2 Then gStrikes = gStrikes + 1
            txt = U("0046004C002000B70020C7ACAC80D1A0")
        Case 4
            FlyBall d, 4
            If gBase(1) And gOuts <= 1 And Rnd < 0.35 Then
                gBase(1) = False
                AddOut 2
                txt = U("00520032002000B70020C77CAD040020BC18B824002000280032AC740020B9C8AC100029")
            Else
                AddOut 1
                If gOuts < 3 And (gBase(1) Or gBase(2) Or gBase(3)) Then
                    AdvanceRunners
                    txt = U("00520031002000B70020BC18B824002C0020B300AE300020AC740020D55C0020B2E8ACC4C5290020C774B3D9")
                Else
                    txt = U("00520031002000B70020BC18B824")
                End If
            End If
            NextBatter
        Case 5
            FlyBall d, 5
            AddOut 1
            If gOuts < 3 And gBase(3) And Rnd < 0.55 Then
                gBase(3) = False
                AddRuns 1
                txt = U("00520031002000B70020BC18B824002C00200033B2E8ACC40020B300AE300020AC740020C815C0B000200028002B00310029")
            Else
                txt = U("00520031002000B70020BC18B82400200028C7A5AE300020AC80D1A00029") & Side(d)
            End If
            NextBatter
        Case 6
            FlyBall d, 6
            AddOut 1
            txt = U("00520031002000B70020BC18B82400200028C989C2DC0029")
            NextBatter
        Case 7, 8, 9, 10
            FlyBall d, res
            gHits(bat) = gHits(bat) + 1
            Select Case res
                Case 7: txt = U("00530031002000B700200031B2E8ACC40020C2B9C778") & Side(d)
                Case 8: txt = U("00530032002000B700200032B2E8ACC40020C2B9C778") & Side(d)
                Case 9: txt = U("00530033002000B700200033B2E8ACC40020C2B9C778") & Side(d)
                Case Else: txt = U("00530034002000B70020CD5CC8850020C2B9C778002C0020C804B7C90020C815C0B00021")
            End Select
            AdvanceHit res - 6
            NextBatter
    End Select
    DrawAll
    Comment txt
    If gPAEnd Then
        gPA(bat) = gPA(bat) + 1
        If res = 10 Then gHR(bat) = gHR(bat) + 1
        If (res = 1 Or res = 2) And InStr(txt, "R0") = 1 Then gK(bat) = gK(bat) + 1
        LogAdd txt
    End If
    DrawMatchup
    If res = 10 Then Cheer
    If Not gOver And gOuts >= 3 Then
        Pause 1.1
        EndHalf
    End If
End Sub

Private Sub NextBatter()
    gPAEnd = True
    gBalls = 0
    gStrikes = 0
End Sub

Private Sub AddOut(ByVal n As Integer)
    gOuts = gOuts + n
    If gOuts > 3 Then gOuts = 3
End Sub

Private Sub AddRuns(ByVal n As Integer)
    Dim k As Integer
    If n <= 0 Then Exit Sub
    k = gInning
    If k > 12 Then k = 12
    gScore(gHalf) = gScore(gHalf) + n
    gLine(gHalf, k) = gLine(gHalf, k) + n
    If gHalf = 1 And gInning >= gInnings And gScore(1) > gScore(0) Then gOver = True
End Sub

Private Sub Walk()
    If gBase(1) Then
        If gBase(2) Then
            If gBase(3) Then AddRuns 1
            gBase(3) = True
        End If
        gBase(2) = True
    End If
    gBase(1) = True
End Sub

Private Sub AdvanceRunners()
    Dim runs As Integer
    If gBase(3) Then runs = 1
    gBase(3) = gBase(2)
    gBase(2) = gBase(1)
    gBase(1) = False
    AddRuns runs
End Sub

Private Sub AdvanceHit(ByVal n As Integer)
    Dim b As Integer, runs As Integer
    For b = 3 To 1 Step -1
        If gBase(b) Then
            If b + n >= 4 Then
                runs = runs + 1
            Else
                gBase(b + n) = True
            End If
            gBase(b) = False
        End If
    Next b
    If n >= 4 Then
        runs = runs + 1
    Else
        gBase(n) = True
    End If
    AddRuns runs
End Sub

Private Sub EndHalf()
    Dim i As Integer
    gOuts = 0: gBalls = 0: gStrikes = 0
    For i = 1 To 3
        gBase(i) = False
    Next i
    If gHalf = 0 Then
        If gInning >= gInnings And gScore(1) > gScore(0) Then
            ShowGameOver
            Exit Sub
        End If
        gHalf = 1
    Else
        If (gInning >= gInnings And gScore(0) <> gScore(1)) Or gInning >= 12 Then
            ShowGameOver
            Exit Sub
        End If
        gHalf = 0
        gInning = gInning + 1
    End If
    BeginHalf
End Sub

Private Sub ShowGameOver()
    Dim txt As String
    CancelCpu
    gOver = True
    DrawAll
    If gScore(0) > gScore(1) Then
        txt = TeamName(0) & U("0020C6B0C704")
    ElseIf gScore(1) > gScore(0) Then
        txt = TeamName(1) & U("0020C6B0C704")
    Else
        txt = U("B3D9B960")
    End If
    Comment U("BD84C11D0020C644B8CC002000B70020") & TeamName(0) & " " & gScore(0) & " : " & gScore(1) & " " & TeamName(1) & U("002000B70020") & txt
    Hint U("0027C0C80020BD84C11D00270020B2E8CD94B97C0020B204B974BA740020CC98C74CBD80D1300020B2E4C2DC0020C2DCC791D574C694002E")
End Sub

' batted ball as a chart series: direction from timing, distance from result
Private Sub FlyBall(ByVal d As Double, ByVal res As Integer)
    ' side view: distance to the right, height up; direction (pull / push) only in the comment
    Dim dist As Double, peak As Double, t0 As Double, p As Double, lastDraw As Double
    Select Case res
        Case 3: dist = -12: peak = 18 + Rnd * 8
        Case 4: dist = 32: peak = 1.2
        Case 5: dist = 82: peak = 30
        Case 6: dist = 42: peak = 5
        Case 7: dist = 56: peak = 10
        Case 8: dist = 80: peak = 16
        Case 9: dist = 94: peak = 20
        Case Else: dist = 118: peak = 32
    End Select
    If res <> 3 Then
        dist = dist * (0.95 + Rnd * 0.1)
        peak = peak * (0.9 + Rnd * 0.2)
        If res <> 10 And dist > 97 Then dist = 97
    End If
    gLastDist = Abs(Round(dist))
    ReDim gHT(1 To N_HIT, 1 To 2)
    gHN = 0
    lastDraw = -1
    t0 = Timer
    Do
        p = Since(t0) / 0.6
        If p > 1 Then p = 1
        If p - lastDraw >= 1 / N_HIT Or p >= 1 Then
            lastDraw = p
            TrailAdd gHT, gHN, N_HIT, 0.5 + dist * p, 10 * (1 - p) + 4 * peak * p * (1 - p)
            Dat.Range(R_HIT).Value = gHT
            EscCheck
            DoEvents
        End If
    Loop Until p >= 1
End Sub

' ---------------------------------------------------------------- drawing state

Private Function Dots(ByVal n As Integer, ByVal total As Integer) As String
    Dim i As Integer, s As String
    For i = 1 To total
        If i <= n Then s = s & ChrW(&H25CF) Else s = s & ChrW(&H25CB)
    Next i
    Dots = s
End Function

Private Sub DrawBases()
    Dim s As String, i As Integer
    For i = 1 To 3
        If gBase(i) Then s = s & i & ChrW(&H25C6) & " " Else s = s & i & ChrW(&H25C7) & " "
    Next i
    Main.Range("S8").Value = Trim$(s)
End Sub

Private Sub DrawAll()
    Dim pit As String, bat As String
    With Main
        .Range("S4").Value = HalfName()
        .Range("S5").Value = Dots(gBalls, 3)
        .Range("S6").Value = Dots(gStrikes, 2)
        .Range("S7").Value = Dots(gOuts, 2)
    End With
    DrawBases
    DrawMatchup
    bat = TeamName(gHalf)
    pit = TeamName(1 - gHalf)
    If gMode = 1 Then
        If gHalf = 0 Then
            Hint U("B2F9C0AC0028B09800290020C785B8250020CC28B840002000B70020C2DCB098B9ACC624B97C0020ACE0B974ACE00020B9E4D2B8B9ADC2A40020C140C7440020D074B9ADD558C138C694002E")
        Else
            Hint U("AC70B798CC980020C790B8CC0020C218C2E00020C911002000B70020BC18C601B960C77400200031003000300025AC000020B418B2940020C21CAC04002000530070006100630065B85C0020D655C815D558C138C694002E")
        End If
    Else
        Hint U("C785B825003A0020") & pit & U("00200028B9E4D2B8B9ADC2A40020C1400020D074B9AD00290020002F0020D655C815003A0020") & bat & " (Space)"
    End If
    DrawLineScore
End Sub

Private Sub DrawLineScore()
    Dim i As Integer
    With Main
        .Range("C5:N6").ClearContents
        For i = 1 To 12
            If i < gInning Or (i = gInning) Then .Cells(5, 2 + i).Value = gLine(0, i)
            If i < gInning Or (i = gInning And gHalf = 1) Then .Cells(6, 2 + i).Value = gLine(1, i)
        Next i
        If gOver And gHalf = 0 And gInning <= 12 Then .Cells(6, 2 + gInning).Value = "X"
        .Range("O5").Value = gScore(0)
        .Range("O6").Value = gScore(1)
        .Range("P5").Value = gHits(0)
        .Range("P6").Value = gHits(1)
    End With
End Sub
